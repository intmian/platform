import {post} from "../../common/api";
// API 令牌（给 CLI / AI 用）：每个登录用户管理自己的令牌

export interface ApiToken {
    ID: string;
    Name: string;
    // 原文；早期只存了哈希的令牌为空
    Token: string;
    Hint: string;
    // 空表示跟随账号权限
    Permissions: string[] | null;
    CreatedAt: number;
    ExpireAt: number;
    LastUsedAt: number;
    LastUsedIP: string;
}

export async function listApiTokens(): Promise<{ Tokens: ApiToken[]; AccountPermissions: string[] }> {
    return await post("/misc/api-token/list", {});
}

export async function createApiToken(name: string, permissions: string[], expireDays: number): Promise<{ Token: string; Record: ApiToken }> {
    return await post("/misc/api-token/create", {Name: name, Permissions: permissions, ExpireDays: expireDays});
}

export async function updateApiToken(id: string, permissions: string[]): Promise<ApiToken> {
    return await post("/misc/api-token/update", {ID: id, Permissions: permissions});
}

export async function deleteApiToken(id: string): Promise<void> {
    await post("/misc/api-token/delete", {ID: id});
}
