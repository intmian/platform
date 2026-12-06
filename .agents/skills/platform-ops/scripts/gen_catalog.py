#!/usr/bin/env python3
"""从后端源码生成接口目录 reference/api.md。只在手动“刷新技能”时运行，不挂在提交或构建上。

  python3 .agents/skills/platform-ops/scripts/gen_catalog.py

扫描内容：
- backend/services/*：`CmdXxx share.Cmd = "xxx"` 常量，配上同包里的 XxxReq / XxxRet 结构体；
- 这些结构体引用的 protocol.* 类型（附在末尾）；
- backend/platform/*_root.go 里注册的 HTTP 路由，附处理函数位置和函数里声明的请求结构。
"""
from __future__ import annotations

import datetime as dt
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
BACKEND = ROOT / 'backend'
OUT = Path(__file__).resolve().parents[1] / 'reference' / 'api.md'

CMD_RE = re.compile(r'^\s*(?:const\s+)?Cmd(\w+)\s+\w+\.Cmd\s*=\s*"([^"]+)"', re.M)
STRUCT_RE = re.compile(r'^type\s+(\w+)\s+struct\s*\{', re.M)
ROUTE_RE = re.compile(r'(\w+)\.(POST|GET)\("([^"]+)",\s*(?:m\.)?([\w.]+)\)')
SERVICE_NAME = {'todone': 'todone', 'auto': 'auto', 'account': 'account', 'cmd': 'cmd'}


def block_from(text: str, start: int) -> str:
    """从 start 处的 `{` 开始截到配对的 `}`。"""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if depth == 0:
                return text[start:i + 1]
    return text[start:]


def structs_in(dir_: Path) -> dict[str, str]:
    out = {}
    for f in sorted(dir_.rglob('*.go')):
        if f.name.endswith('_test.go'):
            continue
        text = f.read_text(encoding='utf-8')
        for m in STRUCT_RE.finditer(text):
            out[m.group(1)] = f'type {m.group(1)} struct ' + block_from(text, m.end() - 1)
    return out


def strip_comments(go: str) -> str:
    return '\n'.join(ln for ln in go.splitlines() if not ln.strip().startswith('//'))


def services_section() -> tuple[list[str], set[str]]:
    lines, protocol_refs = [], set()
    for svc_dir in sorted((BACKEND / 'services').iterdir()):
        if not svc_dir.is_dir() or svc_dir.name not in SERVICE_NAME:
            continue
        structs = structs_in(svc_dir)
        cmds = []
        for f in sorted(svc_dir.rglob('*.go')):
            if f.name.endswith('_test.go'):
                continue
            for m in CMD_RE.finditer(f.read_text(encoding='utf-8')):
                cmds.append((m.group(1), m.group(2), f.relative_to(ROOT)))
        if not cmds:
            continue
        lines.append(f'## 服务 `{SERVICE_NAME[svc_dir.name]}`（{len(cmds)} 个命令）\n')
        lines.append(f'调用：`plat.py call {SERVICE_NAME[svc_dir.name]} <命令> \'<json>\'`（UserID 自动补）。\n')
        for base, name, src in cmds:
            lines.append(f'### `{name}`\n')
            lines.append(f'来源：`{src}`\n')
            body = []
            for suffix in ('Req', 'Ret'):
                s = structs.get(base + suffix)
                if s:
                    s = strip_comments(s)
                    body.append(s)
                    protocol_refs.update(re.findall(r'protocol\.(\w+)', s))
                    # 嵌入的同包结构体（如 LibraryTaskScope）也带上
                    for emb in re.findall(r'^\s+([A-Z]\w+)\s*$', s, re.M):
                        if emb in structs:
                            body.append(strip_comments(structs[emb]))
            lines.append('```go\n' + ('\n'.join(body) if body else '// 没找到同名 Req/Ret 结构体，去来源文件看') + '\n```\n')
    return lines, protocol_refs


def protocol_section(refs: set[str]) -> list[str]:
    structs = structs_in(BACKEND / 'services' / 'todone' / 'protocol')
    seen, queue, out = set(), sorted(refs), []
    while queue:
        name = queue.pop(0)
        if name in seen or name not in structs:
            continue
        seen.add(name)
        s = strip_comments(structs[name])
        out.append(s)
        for ref in re.findall(r'\b(P[A-Z]\w+)\b', s):
            if ref not in seen:
                queue.append(ref)
    if not out:
        return []
    return ['## 附：protocol 类型\n', '```go\n' + '\n\n'.join(out) + '\n```\n']


def one_line(go: str) -> str:
    return ' '.join(re.sub(r'//.*', '', strip_comments(go)).split())


PLATFORM_STRUCTS: dict[str, str] = {}


def handler_info(handler: str) -> tuple[str, str]:
    if not PLATFORM_STRUCTS:
        PLATFORM_STRUCTS.update(structs_in(BACKEND / 'platform'))
    func = handler.split('.')[-1]
    for f in sorted((BACKEND / 'platform').glob('*.go')):
        if f.name.endswith('_test.go'):
            continue
        text = f.read_text(encoding='utf-8')
        m = re.search(r'^func \([^)]*\) ' + re.escape(func) + r'\(', text, re.M)
        if not m:
            continue
        lineno = text[:m.start()].count('\n') + 1
        body = block_from(text, text.index('{', m.end()))
        req = ''
        rm = re.search(r'(?:var\s+req\s+|req\s*:=\s*)(struct\s*\{)', body)
        if rm:
            req = one_line('struct ' + block_from(body, rm.end(1) - 1))
        else:
            rm = re.search(r'var\s+req\s+([\w.]+)', body)
            if rm:
                name = rm.group(1)
                req = one_line(PLATFORM_STRUCTS[name]) if name in PLATFORM_STRUCTS else name
        return f'{f.relative_to(ROOT)}:{lineno}', req
    return '', ''


def routes_section() -> list[str]:
    lines = ['## HTTP 路由（平台自带接口）\n',
             '调用：`plat.py post <路径> \'<json>\'`。`/admin/*` 需要 admin 权限；`/misc/api-token/*` 令牌调不了。\n']
    for f in sorted((BACKEND / 'platform').glob('*_root.go')):
        text = f.read_text(encoding='utf-8')
        prefixes = {m.group(1): m.group(2) for m in re.finditer(r'(\w+)\s*:=\s*r\.Group\("([^"]+)"', text)}
        for m in ROUTE_RE.finditer(text):
            var, method, path, handler = m.groups()
            full = prefixes.get(var, '') + path
            loc, req = handler_info(handler)
            line = f'- `{method} {full}` → `{handler}`' + (f'（`{loc}`）' if loc else '')
            if req:
                line += f'\n  - 请求：`` {req} ``'
            lines.append(line)
    lines.append('')
    return lines


def main() -> None:
    try:
        sha = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        sha = '?'
    svc_lines, refs = services_section()
    parts = [
        '# 接口目录（自动生成，勿手改）\n',
        f'由 `scripts/gen_catalog.py` 于 {dt.date.today()} 从源码 `{sha}` 生成。目录可能比代码旧：对不上时以源码为准，'
        '刷新方法见 SKILL.md。\n',
        *svc_lines,
        *routes_section(),
        *protocol_section(refs),
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text('\n'.join(parts), encoding='utf-8')
    print(f'已生成 {OUT.relative_to(ROOT)}（{OUT.stat().st_size // 1024} KB）')


if __name__ == '__main__':
    main()
