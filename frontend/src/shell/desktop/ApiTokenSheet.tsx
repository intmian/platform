import {useEffect, useState} from "react";
import {Alert, Button, Empty, Flex, Input, message, Modal, Popconfirm, Radio, Select, Space, Spin, Tag, Typography} from "antd";
import {CopyOutlined, DeleteOutlined, EditOutlined, KeyOutlined, PlusOutlined} from "@ant-design/icons";
import dayjs from "dayjs";
import TagInput from "../../common/TagInput";
import {ApiToken, createApiToken, deleteApiToken, listApiTokens, updateApiToken} from "./apiTokenApi";

// API 令牌：给本机 CLI / AI 调接口用，免得每次模拟登录。从桌面右上角的头像菜单打开，所有登录用户都能管理自己的令牌。
// 权限默认跟随账号（账号以后加了权限，令牌也跟着有）；需要时可以收窄成账号权限的一部分。

const CLI_LOGIN = "python3 .agents/skills/platform-ops/scripts/plat.py login";

const EXPIRE_OPTIONS = [
    {value: 0, label: "不过期"},
    {value: 30, label: "30 天"},
    {value: 90, label: "90 天"},
    {value: 365, label: "1 年"},
];

function errText(e: unknown): string {
    return e instanceof Error && e.message ? `：${e.message}` : "";
}

function timeText(unix: number): string {
    return dayjs.unix(unix).format("YYYY-MM-DD HH:mm");
}

// 权限选择：跟随账号 / 只给一部分。
// 后端用“空列表”表示跟随账号，所以模式要单独记：自定义模式下删光了权限不能当成跟随账号（那反而是全部权限），这时禁止保存。
function PermissionPicker({accountPermissions, follow, onFollowChange, value, onChange}: {
    accountPermissions: string[];
    follow: boolean;
    onFollowChange: (follow: boolean) => void;
    value: string[];
    onChange: (v: string[]) => void;
}) {
    return <Space direction="vertical" style={{width: "100%"}}>
        <Radio.Group value={follow ? "follow" : "custom"} onChange={(e) => {
            const nextFollow = e.target.value === "follow";
            onFollowChange(nextFollow);
            onChange(nextFollow ? [] : [...accountPermissions]);
        }}>
            <Radio value="follow">跟随账号权限</Radio>
            <Radio value="custom">只给一部分</Radio>
        </Radio.Group>
        {follow
            ? <Typography.Text type="secondary">现在是：{accountPermissions.join("、") || "无"}。账号加了权限，令牌也会跟着有。</Typography.Text>
            : <TagInput tagOps={accountPermissions} tags={value} onChange={onChange} tips="至少选一个权限" style={{width: "100%"}}/>}
    </Space>;
}

function CreateModal({accountPermissions, onCreated, onCancel}: {
    accountPermissions: string[];
    onCreated: (record: ApiToken, raw: string) => void;
    onCancel: () => void;
}) {
    const [name, setName] = useState("");
    const [follow, setFollow] = useState(true);
    const [permissions, setPermissions] = useState<string[]>([]);
    const [expireDays, setExpireDays] = useState(0);
    const [loading, setLoading] = useState(false);

    const submit = async () => {
        setLoading(true);
        try {
            const ret = await createApiToken(name.trim(), permissions, expireDays);
            onCreated(ret.Record, ret.Token);
        } catch (e) {
            message.error("生成失败" + errText(e));
            setLoading(false);
        }
    };

    return <Modal open title="新建 API 令牌" onCancel={onCancel} onOk={() => void submit()}
                  okText="生成" cancelText="取消" okButtonProps={{loading, disabled: name.trim() === "" || (!follow && permissions.length === 0)}}>
        <Space direction="vertical" size="middle" style={{width: "100%"}}>
            <Input placeholder="名称，比如：MacBook 上的 AI" value={name} onChange={(e) => setName(e.target.value)}/>
            <PermissionPicker accountPermissions={accountPermissions} follow={follow} onFollowChange={setFollow}
                              value={permissions} onChange={setPermissions}/>
            <Flex align="center" gap={8}>
                <span>有效期</span>
                <Select value={expireDays} onChange={setExpireDays} options={EXPIRE_OPTIONS} style={{width: 120}}/>
            </Flex>
        </Space>
    </Modal>;
}

// 生成后只显示这一次
function RevealModal({raw, onClose}: { raw: string; onClose: () => void }) {
    const copy = (text: string) => {
        void navigator.clipboard.writeText(text).then(() => message.success("已复制"));
    };
    return <Modal open title="令牌已生成" onCancel={onClose} closable={false} maskClosable={false}
                  footer={<Button type="primary" onClick={onClose}>我已保存</Button>}>
        <Space direction="vertical" size="middle" style={{width: "100%"}}>
            <Alert type="warning" showIcon message="只显示这一次，关掉后就看不到了。丢了就吊销重新生成。"/>
            <Space.Compact style={{width: "100%"}}>
                <Input readOnly value={raw} style={{fontFamily: "monospace"}}/>
                <Button icon={<CopyOutlined/>} onClick={() => copy(raw)}>复制</Button>
            </Space.Compact>
            <div>
                <Typography.Text type="secondary">在项目目录运行下面的命令，把令牌粘贴进去：</Typography.Text>
                <Typography.Paragraph copyable={{text: CLI_LOGIN}} style={{marginTop: 4, marginBottom: 0}}>
                    <code>{CLI_LOGIN}</code>
                </Typography.Paragraph>
            </div>
        </Space>
    </Modal>;
}

function EditModal({token, accountPermissions, onSaved, onCancel}: {
    token: ApiToken;
    accountPermissions: string[];
    onSaved: (t: ApiToken) => void;
    onCancel: () => void;
}) {
    const [follow, setFollow] = useState(!token.Permissions || token.Permissions.length === 0);
    const [permissions, setPermissions] = useState<string[]>(token.Permissions ?? []);
    const [loading, setLoading] = useState(false);
    const submit = async () => {
        setLoading(true);
        try {
            onSaved(await updateApiToken(token.ID, permissions));
            message.success("已保存");
        } catch (e) {
            message.error("保存失败" + errText(e));
            setLoading(false);
        }
    };
    return <Modal open title={`修改「${token.Name}」的权限`} onCancel={onCancel} onOk={() => void submit()}
                  okText="保存" cancelText="取消" okButtonProps={{loading, disabled: !follow && permissions.length === 0}}>
        <PermissionPicker accountPermissions={accountPermissions} follow={follow} onFollowChange={setFollow}
                          value={permissions} onChange={setPermissions}/>
    </Modal>;
}

function TokenRow({token, accountPermissions, onEdit, onDeleted}: {
    token: ApiToken;
    accountPermissions: string[];
    onEdit: () => void;
    onDeleted: () => void;
}) {
    const [deleting, setDeleting] = useState(false);
    const follow = !token.Permissions || token.Permissions.length === 0;
    const expired = token.ExpireAt > 0 && token.ExpireAt < Date.now() / 1000;

    const remove = async () => {
        setDeleting(true);
        try {
            await deleteApiToken(token.ID);
            message.success("已吊销");
            onDeleted();
        } catch (e) {
            message.error("吊销失败" + errText(e));
            setDeleting(false);
        }
    };

    return <Flex gap={12} align="center" wrap="wrap" style={{padding: "12px 0", borderBottom: "1px solid var(--pf-line, #f0f0f0)"}}>
        <KeyOutlined style={{fontSize: 18, color: expired ? "#bbb" : undefined}}/>
        <div style={{flex: 1, minWidth: 220}}>
            <Flex gap={8} align="center" wrap="wrap">
                <Typography.Text strong>{token.Name}</Typography.Text>
                <Typography.Text type="secondary" style={{fontFamily: "monospace", fontSize: 12}}>{token.Hint}…</Typography.Text>
                {expired && <Tag color="red">已过期</Tag>}
            </Flex>
            <Flex gap={4} wrap="wrap" style={{marginTop: 4}}>
                {follow
                    ? <Tag color="blue">跟随账号（{accountPermissions.join("、") || "无"}）</Tag>
                    : token.Permissions!.map((p) => <Tag key={p}>{p}</Tag>)}
            </Flex>
            <Typography.Text type="secondary" style={{fontSize: 12, display: "block", marginTop: 4}}>
                {token.LastUsedAt ? `最后使用 ${timeText(token.LastUsedAt)} · ${token.LastUsedIP}` : "还没用过"}
                {" · "}创建于 {timeText(token.CreatedAt)}
                {token.ExpireAt > 0 && ` · ${expired ? "已于" : ""}${timeText(token.ExpireAt)} 过期`}
            </Typography.Text>
        </div>
        <Space>
            <Button icon={<EditOutlined/>} onClick={onEdit}>权限</Button>
            <Popconfirm title="吊销后用这个令牌的 CLI 会立刻失效" okText="吊销" cancelText="取消"
                        okButtonProps={{danger: true}} onConfirm={() => void remove()}>
                <Button danger icon={<DeleteOutlined/>} loading={deleting}>吊销</Button>
            </Popconfirm>
        </Space>
    </Flex>;
}

export function ApiTokenSheet({open, onClose}: { open: boolean; onClose: () => void }) {
    const [tokens, setTokens] = useState<ApiToken[] | null>(null);
    const [accountPermissions, setAccountPermissions] = useState<string[]>([]);
    const [creating, setCreating] = useState(false);
    const [revealed, setRevealed] = useState<string | null>(null);
    const [editing, setEditing] = useState<ApiToken | null>(null);

    // 每次打开都重新拉一遍，最后使用时间才是新的
    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setTokens(null);
        listApiTokens()
            .then((ret) => {
                if (cancelled) return;
                setTokens(ret.Tokens);
                setAccountPermissions(ret.AccountPermissions);
            })
            .catch((e) => {
                if (cancelled) return;
                message.error("获取令牌失败" + errText(e));
                setTokens([]);
            });
        return () => {
            cancelled = true;
        };
    }, [open]);

    return <>
        <Modal open={open} onCancel={onClose} title="API 令牌" footer={null} width={560} className="pf-sheet">
            <Flex justify="space-between" align="center" gap={12} style={{marginBottom: 8}}>
                <Typography.Text type="secondary">给本机的命令行和 AI 调接口用，不用再模拟登录。</Typography.Text>
                <Button type="primary" icon={<PlusOutlined/>} onClick={() => setCreating(true)}>新建</Button>
            </Flex>
            {tokens === null && <Flex justify="center" style={{padding: 32}}><Spin/></Flex>}
            {tokens?.length === 0 && <Empty description="还没有令牌" style={{padding: "16px 0"}}/>}
            {tokens?.map((t) => <TokenRow
                key={t.ID}
                token={t}
                accountPermissions={accountPermissions}
                onEdit={() => setEditing(t)}
                onDeleted={() => setTokens((list) => list && list.filter((x) => x.ID !== t.ID))}
            />)}
        </Modal>
        {creating && <CreateModal
            accountPermissions={accountPermissions}
            onCancel={() => setCreating(false)}
            onCreated={(record, raw) => {
                setCreating(false);
                setTokens((list) => [...(list ?? []), record]);
                setRevealed(raw);
            }}
        />}
        {revealed && <RevealModal raw={revealed} onClose={() => setRevealed(null)}/>}
        {editing && <EditModal
            token={editing}
            accountPermissions={accountPermissions}
            onCancel={() => setEditing(null)}
            onSaved={(t) => {
                setEditing(null);
                setTokens((list) => list && list.map((x) => x.ID === t.ID ? t : x));
            }}
        />}
    </>;
}
