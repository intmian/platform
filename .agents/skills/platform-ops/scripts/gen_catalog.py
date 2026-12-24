#!/usr/bin/env python3
"""从后端源码生成接口目录 reference/api.md。只在手动“刷新技能”时运行，不挂在提交或构建上。

  python3 .agents/skills/platform-ops/scripts/gen_catalog.py

扫描内容：
- backend/services/*：`CmdXxx share.Cmd = "xxx"` 常量，配上同包里的 XxxReq / XxxRet 结构体；
- 这些结构体引用的 protocol.* 类型（附在末尾）；
- backend/platform/*_root.go 里注册的 HTTP 路由，附处理函数位置、请求和能静态识别的响应类型。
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


def related_types(structs: dict[str, str], roots: list[str], skip=()) -> list[str]:
    """按字段类型递归，包括同包结构、切片、指针和嵌入结构。"""
    seen, queue, lines = set(skip), list(roots), []
    while queue:
        name = queue.pop(0)
        if name in seen or name not in structs:
            continue
        seen.add(name)
        body = strip_comments(structs[name])
        lines.append(f'### `{name}`\n\n```go\n{body}\n```\n')
        queue.extend(field_types(body))
    return lines


def field_types(body):
    for line in body.splitlines()[1:]:
        tokens = line.split('//')[0].split('`')[0].split()
        if not tokens or tokens[0] == '}':
            continue
        field = tokens[-1]
        yield field.rsplit(']', 1)[-1].lstrip('*').split('.')[-1]


def services_section() -> list[str]:
    lines = []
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
        lines.append(f'## 服务 `{svc_dir.name}`（{len(cmds)} 个命令）\n')
        lines.append(f"调用：`plat.py call {svc_dir.name} <命令> '<json>'`（UserID 自动补）。\n")
        refs, defined = [], set()
        for base, name, src in cmds:
            lines.append(f'### `{name}`\n')
            lines.append(f'来源：`{src}`\n')
            if (svc_dir.name, name) == ('cmd', 'getTools'):
                base = 'GetTool'
            body = []
            for suffix in ('Req', 'Ret'):
                key = base + suffix
                if key in structs:
                    defined.add(key)
                    body.append(strip_comments(structs[key]))
                    refs.extend(field_types(body[-1]))
            lines.append('```go\n' + ('\n'.join(body) if body else '// 未识别同名 Req/Ret') + '\n```\n')
        lines.extend(related_types(structs, refs, defined))
    return lines


def one_line(go: str) -> str:
    return ' '.join(re.sub(r'//.*', '', strip_comments(go)).split())


PLATFORM_STRUCTS: dict[str, str] = {}


def handler_info(handler: str):
    if not PLATFORM_STRUCTS:
        PLATFORM_STRUCTS.update(structs_in(BACKEND / 'share'))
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
        rm = re.search(r'(?:var\s+req\s+|(?:req|opr|body)\s*:=\s*)(struct\s*\{)', body)
        if rm:
            req = one_line('struct ' + block_from(body, rm.end(1) - 1))
        else:
            rm = re.search(r'var\s+req\s+([\w.]+)', body)
            if rm:
                name = rm.group(1)
                local = re.search(r'type\s+' + re.escape(name) + r'\s+struct\s*\{', body)
                if local:
                    req = one_line('struct ' + block_from(body, local.end() - 1))
                else:
                    req = one_line(PLATFORM_STRUCTS[name]) if name in PLATFORM_STRUCTS else name
        if func == 'aiConfigSet':
            req = 'AIPlatformConfig'
        if 'c.FormFile(' in body or 'c.PostForm(' in body:
            fields = dict.fromkeys(re.findall(r'c\.(?:FormFile|PostForm)\("([^"]+)"\)', body))
            req = 'multipart/form-data ' + ', '.join(fields)
        # 只识别能从成功返回表达式确定的类型。切勿将任意变量名当成响应契约。
        resp = ''
        match = re.search(r'(?:OkReturn\(c,\s*|makeOkReturn\()([\w.]+)\{', body)
        if match and match[1] in PLATFORM_STRUCTS:
            resp = match[1]
        elif 'map[string]bool{"suc": true}' in body:
            resp = '{"suc": true}'
        elif re.search(r'OkReturn\((?:c, )?nil\)', body):
            resp = 'null'
        else:
            # 返回局部变量或匿名值的接口无法按字面量推断。
            resp = {
                'moneyImportExcelConfirm': 'moneyImportConfirmResp',
                'moneyDashboardGet': 'moneyDashboardResp',
                'homeLayoutGet': 'homeLayoutRecord', 'homeLayoutSet': 'homeLayoutRecord',
                'aiConfigGet': 'AIPlatformConfig', 'aiProviderModels': '[]AIDiscoveredModel',
                'getR2PresignedURL': '{UploadURL, PublicURL}',
                'check': '{User, Permission, ValidTime}', 'searchBiLog': '{List, Total}',
            }.get(func, '')
        return f'{f.relative_to(ROOT)}:{lineno}', req, resp
    return '', '', ''


def routes_section() -> list[str]:
    refs = []
    lines = ['## HTTP 路由（平台自带接口）\n',
             '调用：`plat.py post <路径> \'<json>\'`。`/admin/*` 需要 admin 权限；`/misc/api-token/*` 令牌调不了。\n']
    for f in sorted((BACKEND / 'platform').glob('*_root.go')):
        text = f.read_text(encoding='utf-8')
        prefixes = {m.group(1): m.group(2) for m in re.finditer(r'(\w+)\s*:=\s*r\.Group\("([^"]+)"', text)}
        for m in ROUTE_RE.finditer(text):
            var, method, path, handler = m.groups()
            full = prefixes.get(var, '') + path
            loc, req, resp = handler_info(handler)
            line = f'- `{method} {full}` → `{handler}`' + (f'（`{loc}`）' if loc else '')
            if req:
                line += f'\n  - 请求：`` {req} ``'
                if req.startswith('type '):
                    refs.extend(field_types(PLATFORM_STRUCTS[req.split()[1]]))
            if resp:
                line += f'\n  - 返回 data：`{resp}`'
                refs.append(resp.lstrip('[]'))
            if handler == 'aiRun':
                line += '\n  - library.reviewNotesDigest：`libraryReviewNoteDigestPayload` → `libraryReviewDigestResp`'
                refs.extend(['libraryReviewNoteDigestPayload', 'libraryReviewDigestResp'])
            lines.append(line)
    lines.append('\n## HTTP 请求与响应类型\n')
    lines.extend(related_types(PLATFORM_STRUCTS, refs))
    return lines


def main() -> None:
    try:
        sha = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        sha = '?'
    parts = [
        '# 接口目录（自动生成，勿手改）\n',
        f'由 `scripts/gen_catalog.py` 于 {dt.date.today()} 从源码 `{sha}` 生成。目录可能比代码旧：对不上时以源码为准，'
        '刷新方法见 SKILL.md。\n',
        'RPC 按命令名查 Req、Ret，平台接口按路径查。JSON 字段优先用 json 标签，否则保留 Go 大小写。嵌入字段展开到外层。'
        '一般返回 {code, msg, data}，本文列的是 data 类型。未识别的返回省略，不能据此推断为空。GET 和 multipart/form-data 仅供参考，post 命令只发 JSON。\n',
        *services_section(),
        *routes_section(),
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text('\n'.join(parts).rstrip() + '\n', encoding='utf-8')
    print(f'已生成 {OUT.relative_to(ROOT)}（{OUT.stat().st_size // 1024} KB）')


if __name__ == '__main__':
    main()
