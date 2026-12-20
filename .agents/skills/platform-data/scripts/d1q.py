#!/usr/bin/env python3
"""查 D1：测试库随便读写，生产库只放行单条只读语句。

用法（在仓库根目录运行）：
  python3 .agents/skills/platform-data/scripts/d1q.py test  "SELECT ..."   # 测试库（Todone 测试 Worker 绑的库），读写都行
  python3 .agents/skills/platform-data/scripts/d1q.py prod  "SELECT ..."   # 生产 Todone 库，只读
  python3 .agents/skills/platform-data/scripts/d1q.py log   "SELECT ..."   # 生产日志库，只读
  复杂 SQL 可以用 --file .tmp/query.sql 替代 SQL 参数，只接受仓库 .tmp/ 下的 UTF-8 .sql 文件。
  加 --raw 输出 wrangler 的原始 JSON（含 rows_read 等 meta），默认每行一条结果。

库名和 --config 由脚本按目标自动带上，不会配错库。生产库的只读判断宁可误拒：
只认单条 SELECT / WITH…SELECT / EXPLAIN，以及几种只读 PRAGMA；出现任何写入类关键字都拒绝。
改生产数据不走这里，照 platform-data 技能先备份、再问。
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
PROXY_DIR = os.environ.get("D1_PROXY_DIR") or os.path.join(os.path.dirname(REPO), "gorm-d1-adapter", "workers", "d1-proxy")

TARGETS = {
    "test": ("wrangler.test.local.toml", False),
    "prod": ("wrangler.todone-release.local.toml", True),
    "log": ("wrangler.log-release.local.toml", True),
}

WRITE_WORDS = {
    "INSERT", "UPDATE", "DELETE", "REPLACE", "UPSERT", "CREATE", "DROP", "ALTER", "ATTACH", "DETACH",
    "VACUUM", "REINDEX", "ANALYZE", "TRUNCATE", "BEGIN", "COMMIT", "ROLLBACK", "SAVEPOINT", "RELEASE",
}
READ_PRAGMAS = {"table_info", "table_xinfo", "table_list", "index_list", "index_info", "index_xinfo", "foreign_key_list"}


def strip_sql(sql: str) -> str:
    """去掉注释和字符串/标识符字面量，只留下语句骨架用来判断。"""
    out, i, n = [], 0, len(sql)
    while i < n:
        c = sql[i]
        if sql.startswith("--", i):
            j = sql.find("\n", i)
            i = n if j < 0 else j
        elif sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            if j < 0:
                raise ValueError("注释没有闭合")
            i = j + 2
        elif c in "'\"`[":
            end = "]" if c == "[" else c
            j = i + 1
            while True:
                j = sql.find(end, j)
                if j < 0:
                    raise ValueError("引号没有闭合")
                if end != "]" and sql.startswith(end * 2, j):  # 'it''s' 这种转义
                    j += 2
                    continue
                break
            out.append(" ? ")
            i = j + 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def check_read_only(sql: str) -> str:
    """生产库：不是单条只读语句就返回拒绝原因，是就返回空串。"""
    try:
        bare = strip_sql(sql).strip()
    except ValueError as e:
        return str(e)
    bare = bare.rstrip(";").strip()
    if not bare:
        return "空语句"
    if ";" in bare:
        return "只能一条语句"
    words = re.findall(r"[A-Za-z_]+", bare.upper())
    hit = sorted(set(words) & WRITE_WORDS)
    if hit:
        return "含写入类关键字：" + ", ".join(hit)
    first = words[0] if words else ""
    if first in ("SELECT", "WITH", "EXPLAIN", "VALUES"):
        return ""
    if first == "PRAGMA":
        m = re.match(r"(?is)^pragma\s+(\w+)\s*(\(\s*\?\s*\)|\(\s*\w+\s*\))?$", bare)
        if m and m.group(1).lower() in READ_PRAGMAS:
            return ""
        return "只放行只读的 PRAGMA：" + ", ".join(sorted(READ_PRAGMAS))
    return "生产库只放行 SELECT / WITH / EXPLAIN / 只读 PRAGMA"


def db_name(config_path: str) -> str:
    with open(config_path, encoding="utf-8") as f:
        for line in f:
            m = re.match(r'\s*database_name\s*=\s*"([^"]+)"', line)
            if m:
                return m.group(1)
    raise SystemExit(f"{os.path.basename(config_path)} 里没找到 database_name")


def main(argv):
    raw = "--raw" in argv
    args = [a for a in argv if a != "--raw"]
    if len(args) == 2 and args[0] in TARGETS and args[1] != "--file":
        target, sql = args
    elif len(args) == 3 and args[0] in TARGETS and args[1] == "--file":
        target = args[0]
        try:
            path = Path(args[2]).resolve()
            if not path.is_relative_to(Path(REPO) / ".tmp") or path.suffix != ".sql" or not path.is_file():
                print("只接受仓库 .tmp/ 下已存在的 .sql 文件", file=sys.stderr)
                return 2
            sql = path.read_text(encoding="utf-8-sig")
        except (OSError, RuntimeError, ValueError) as e:
            print(f"读取 SQL 文件失败：{e}", file=sys.stderr)
            return 2
    else:
        print(__doc__)
        return 2
    if not sql.strip() or "\x00" in sql:
        print("SQL 为空或含有空字符", file=sys.stderr)
        return 2
    config, read_only = TARGETS[target]
    if read_only:
        why = check_read_only(sql)
        if why:
            print(f"拒绝（{target} 是生产库，只读）：{why}", file=sys.stderr)
            return 3
    config_path = os.path.join(PROXY_DIR, config)
    if not os.path.exists(config_path):
        print(f"找不到 {config_path}（可用 D1_PROXY_DIR 指定 d1-proxy 目录）", file=sys.stderr)
        return 2
    cmd = ["npx", "wrangler", "d1", "execute", db_name(config_path), "--remote", "--config", config, "--json", "--command", sql]
    p = subprocess.run(cmd, cwd=PROXY_DIR, capture_output=True, text=True)
    out = p.stdout
    start = out.find("[")
    if p.returncode != 0 or start < 0:
        print((p.stderr or out).strip()[-2000:], file=sys.stderr)
        return p.returncode or 1
    data = json.loads(out[start:])
    if raw:
        print(json.dumps(data, ensure_ascii=False, indent=1))
        return 0
    for part in data:
        for row in part.get("results") or []:
            print(json.dumps(row, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
