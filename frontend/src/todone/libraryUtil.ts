import {
    LibraryExtra,
    LibraryItemFull,
    LibraryItemStatus,
    LibraryLogEntry,
    LibraryLogType,
    LibraryRound,
    LibraryStatusColors,
    LibraryStatusNames,
    PTask,
    TimelineEntry
} from "./net/protocal";

const LIBRARY_AUTO_ROUND_START_COMMENT_PREFIXES = ['开始', '开始了'] as const;

export function createLibraryRoundID(): string {
    return crypto.randomUUID();
}

export function createLibraryScoreID(): string {
    return crypto.randomUUID();
}

/**
 * 创建默认的 LibraryExtra 数据
 */
export function createDefaultLibraryExtra(): LibraryExtra {
    const now = new Date().toISOString();
    return {
        pictureAddress: '',
        pictureAddressDetail: '',
        picturePreview: '',
        author: '',
        year: undefined,
        remark: '',
        category: '',
        isFavorite: false,
        isSensitive: false,
        currentRound: 0,
        rounds: [{
            id: createLibraryRoundID(),
            name: '首周目',
            logs: [{
                type: LibraryLogType.addToLibrary,
                time: now,
            }],
            startTime: now,
        }],
        createdAt: now,
        updatedAt: now,
    };
}

/**
 * 从 Task 的 Note 字段解析 LibraryExtra
 * 如果解析失败或 Note 为空，返回默认值
 */
export function parseLibraryExtra(note: string): LibraryExtra {
    if (!note || note.trim() === '') {
        return createDefaultLibraryExtra();
    }
    try {
        const parsed = JSON.parse(note) as LibraryExtra;
        // 确保必要字段存在
        if (!parsed.rounds || parsed.rounds.length === 0) {
            parsed.rounds = [{
                id: createLibraryRoundID(),
                name: '首周目',
                logs: [],
                startTime: parsed.createdAt || new Date().toISOString(),
            }];
        }
        if (parsed.currentRound === undefined) {
            parsed.currentRound = 0;
        }
        if (!parsed.createdAt) {
            parsed.createdAt = new Date().toISOString();
        }
        if (!parsed.updatedAt) {
            parsed.updatedAt = parsed.createdAt;
        }
        if (parsed.remark === undefined) {
            parsed.remark = '';
        }
        if (parsed.isFavorite === undefined) {
            parsed.isFavorite = false;
        }
        parsed.isSensitive ??= false;
        if (parsed.pictureAddressDetail === undefined) {
            parsed.pictureAddressDetail = '';
        }
        if (parsed.picturePreview === undefined) {
            parsed.picturePreview = '';
        }
        return parsed;
    } catch {
        return createDefaultLibraryExtra();
    }
}

/**
 * 将 LibraryExtra 序列化为 JSON 字符串存入 Task.Note
 * 只写出当前有效字段，老数据里残留的废弃键在下次保存时自然清掉。
 */
export function serializeLibraryExtra(extra: LibraryExtra): string {
    const createdAt = extra.createdAt || new Date().toISOString();
    const updatedAt = extra.updatedAt || createdAt;
    const cleaned: LibraryExtra = {
        pictureAddress: (extra.pictureAddress || '').trim(),
        pictureAddressDetail: (extra.pictureAddressDetail || '').trim(),
        picturePreview: (extra.picturePreview || '').trim(),
        author: extra.author || '',
        ...(extra.year !== undefined ? {year: extra.year} : {}),
        remark: extra.remark || '',
        category: extra.category || '',
        isFavorite: Boolean(extra.isFavorite),
        isSensitive: Boolean(extra.isSensitive),
        currentRound: extra.currentRound,
        rounds: extra.rounds.map((round) => ({
            ...round,
            logs: round.logs.map((log) => {
                if (log.type !== LibraryLogType.score) {
                    return log;
                }
                const {comment: _comment, ...coreLog} = log;
                void _comment;
                return coreLog;
            }),
        })),
        ...(extra.mainScoreID ? {mainScoreID: extra.mainScoreID} : {}),
        createdAt,
        updatedAt,
    };
    return JSON.stringify(cleaned);
}

export function touchLibraryUpdatedAt(extra: LibraryExtra): LibraryExtra {
    extra.updatedAt = new Date().toISOString();
    return extra;
}

export function isUpdatedAtDrivenLogType(logType: LibraryLogType): boolean {
    return logType !== LibraryLogType.timelineCutoff && logType !== LibraryLogType.note;
}

function getLatestUpdatedAtLogTime(extra: LibraryExtra): string | undefined {
    let latestTime: string | undefined;
    let latestMs = Number.MIN_SAFE_INTEGER;

    for (const round of extra.rounds) {
        for (const log of round.logs) {
            if (!isUpdatedAtDrivenLogType(log.type)) {
                continue;
            }
            const timeMs = parseTimeMs(log.time);
            if (Number.isNaN(timeMs)) {
                continue;
            }
            if (timeMs >= latestMs) {
                latestMs = timeMs;
                latestTime = log.time;
            }
        }
    }

    return latestTime;
}

export function syncLibraryUpdatedAtFromLatestLog(extra: LibraryExtra): LibraryExtra {
    const latestTime = getLatestUpdatedAtLogTime(extra);
    if (latestTime) {
        extra.updatedAt = latestTime;
        return extra;
    }
    if (extra.createdAt) {
        extra.updatedAt = extra.createdAt;
    }
    return extra;
}

export function buildLibraryRoundStartComment(roundName: string): string {
    return `开始${roundName}`;
}

export function isLibraryAutoRoundStartComment(comment: string | undefined, roundName: string): boolean {
    const trimmedComment = (comment || '').trim();
    if (!trimmedComment || !roundName) {
        return false;
    }

    return LIBRARY_AUTO_ROUND_START_COMMENT_PREFIXES.some((prefix) => trimmedComment === `${prefix}${roundName}`);
}

function getLibraryAutoRoundStartLog(round: LibraryRound, roundName: string): LibraryLogEntry | undefined {
    const flaggedLog = round.logs.find((log) => (
        log.type === LibraryLogType.changeStatus
        && log.status === LibraryItemStatus.DOING
        && !!log.autoRoundStart
    ));
    if (flaggedLog) {
        return flaggedLog;
    }

    const firstDoingLog = round.logs.find((log) => (
        log.type === LibraryLogType.changeStatus
        && log.status === LibraryItemStatus.DOING
    ));
    if (firstDoingLog && isLibraryAutoRoundStartComment(firstDoingLog.comment, roundName)) {
        firstDoingLog.autoRoundStart = true;
        return firstDoingLog;
    }

    return undefined;
}

export function renameLibraryRound(extra: LibraryExtra, roundIndex: number, roundName: string): LibraryExtra {
    const targetRound = extra.rounds[roundIndex];
    if (!targetRound) {
        return extra;
    }

    const oldRoundName = targetRound.name;
    const autoRoundStartLog = getLibraryAutoRoundStartLog(targetRound, oldRoundName);
    targetRound.name = roundName;

    if (autoRoundStartLog) {
        autoRoundStartLog.autoRoundStart = true;
        autoRoundStartLog.comment = buildLibraryRoundStartComment(roundName);
    }

    return extra;
}

export function updateLibraryRoundStartTime(extra: LibraryExtra, roundIndex: number, startTime: string): LibraryExtra {
    const targetRound = extra.rounds[roundIndex];
    if (!targetRound) {
        return extra;
    }

    targetRound.startTime = startTime;
    const autoRoundStartLog = getLibraryAutoRoundStartLog(targetRound, targetRound.name);
    if (autoRoundStartLog) {
        autoRoundStartLog.autoRoundStart = true;
        autoRoundStartLog.time = startTime;
    }

    return syncLibraryUpdatedAtFromLatestLog(extra);
}

export function deleteLibraryRound(extra: LibraryExtra, roundIndex: number): LibraryExtra {
    if (extra.rounds.length <= 1) {
        return extra;
    }
    if (roundIndex < 0 || roundIndex >= extra.rounds.length) {
        return extra;
    }

    extra.rounds.splice(roundIndex, 1);

    if (extra.currentRound > roundIndex) {
        extra.currentRound -= 1;
    } else if (extra.currentRound === roundIndex) {
        extra.currentRound = Math.min(roundIndex, extra.rounds.length - 1);
    }

    normalizeMainScoreSelection(extra);
    return syncLibraryUpdatedAtFromLatestLog(extra);
}

/**
 * 从 Task 解析为 LibraryItemFull
 */
export function parseLibraryFromTask(task: PTask): LibraryItemFull {
    return {
        taskId: task.ID,
        title: task.Title,
        extra: parseLibraryExtra(task.Note),
        index: task.Index,
        tags: task.Tags,
    };
}

/**
 * 将 LibraryItemFull 转换回 PTask（用于保存）
 */
export function libraryToTask(item: LibraryItemFull, originalTask: PTask): PTask {
    return {
        ...originalTask,
        ID: item.taskId,
        Title: item.title,
        Note: serializeLibraryExtra(item.extra),
        Tags: item.tags,
    };
}

/**
 * 是否允许在同状态下继续写入原因日志
 */
export function canUpdateReasonOnSameStatus(status?: LibraryItemStatus): boolean {
    return status === LibraryItemStatus.WAIT || status === LibraryItemStatus.TODO;
}

export interface LibraryStatusSnapshot {
    status?: LibraryItemStatus;
    todoReason: string;
    waitSince?: string;
    todoSince?: string;
}

export interface LibraryDisplayStatusInfo {
    name: string;
    color: string;
    isExpiredWait: boolean;
}

export interface LibraryDerivedMeta {
    statusSnapshot: LibraryStatusSnapshot;
    latestWaitReason: string;
    isWaitExpired: boolean;
    displayStatus: LibraryDisplayStatusInfo;
    mainScore: LibraryLogEntry | null;
    createdAtMs: number;
    updatedAtMs: number;
}

function parseTimeMs(value?: string): number {
    if (!value) {
        return Number.NaN;
    }
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? Number.NaN : parsed;
}

export function deriveLibraryMeta(extra: LibraryExtra, nowMs: number = Date.now()): LibraryDerivedMeta {
    let latestStatusLog: LibraryLogEntry | undefined;
    let latestStatusMs = Number.MIN_SAFE_INTEGER;
    let latestWaitReason = '';
    let latestWaitReasonMs = Number.MIN_SAFE_INTEGER;
    let latestScoreLog: LibraryLogEntry | null = null;
    let latestScoreMs = Number.MIN_SAFE_INTEGER;
    let latestScoreRoundIndex = -1;
    let latestScoreLogIndex = -1;

    extra.rounds.forEach((round, roundIndex) => {
        round.logs.forEach((log, logIndex) => {
            const timeMs = parseTimeMs(log.time);
            const safeTimeMs = Number.isNaN(timeMs) ? Number.MIN_SAFE_INTEGER : timeMs;

            if (log.type === LibraryLogType.changeStatus) {
                if (!Number.isNaN(timeMs) && timeMs >= latestStatusMs) {
                    latestStatusMs = timeMs;
                    latestStatusLog = log;
                }
                if (
                    log.status === LibraryItemStatus.WAIT
                    && !Number.isNaN(timeMs)
                    && timeMs >= latestWaitReasonMs
                ) {
                    latestWaitReasonMs = timeMs;
                    latestWaitReason = (log.comment || '').trim();
                }
            }

            if (log.type !== LibraryLogType.score) {
                return;
            }

            if (
                latestScoreLog === null
                || safeTimeMs > latestScoreMs
                || (safeTimeMs === latestScoreMs && (
                    roundIndex > latestScoreRoundIndex
                    || (roundIndex === latestScoreRoundIndex && logIndex > latestScoreLogIndex)
                ))
            ) {
                latestScoreLog = log;
                latestScoreMs = safeTimeMs;
                latestScoreRoundIndex = roundIndex;
                latestScoreLogIndex = logIndex;
            }
        });
    });

    const statusSnapshot: LibraryStatusSnapshot = (() => {
        if (latestStatusLog && latestStatusLog.status !== undefined) {
            if (latestStatusLog.status === LibraryItemStatus.TODO) {
                return {
                    status: latestStatusLog.status,
                    todoReason: (latestStatusLog.comment || '').trim(),
                    todoSince: latestStatusLog.time,
                };
            }
            if (latestStatusLog.status === LibraryItemStatus.WAIT) {
                return {
                    status: latestStatusLog.status,
                    todoReason: '',
                    waitSince: latestStatusLog.time,
                };
            }
            return {
                status: latestStatusLog.status,
                todoReason: '',
            };
        }

        return {
            status: undefined,
            todoReason: '',
        };
    })();

    const isWaitExpiredValue = (() => {
        if (!latestStatusLog || latestStatusLog.status !== LibraryItemStatus.WAIT) return false;
        if ((latestStatusLog.comment || '').trim()) return false;
        const start = parseTimeMs(latestStatusLog.time);
        if (Number.isNaN(start)) return false;
        const monthMs = 30 * 24 * 60 * 60 * 1000;
        return (nowMs - start) >= monthMs;
    })();

    const selectedMainScore = extra.mainScoreID
        ? extra.rounds.flatMap((round) => round.logs).find((log) => log.type === LibraryLogType.score && log.id === extra.mainScoreID) || null
        : null;

    const mainScore = selectedMainScore || latestScoreLog;
    const displayStatus: LibraryDisplayStatusInfo = (() => {
        if (statusSnapshot.status === LibraryItemStatus.ARCHIVED) {
            return {
                name: LibraryStatusNames[LibraryItemStatus.ARCHIVED],
                color: LibraryStatusColors[LibraryItemStatus.ARCHIVED],
                isExpiredWait: false,
            };
        }
        if (isWaitExpiredValue) {
            return {
                name: '鸽了',
                color: LibraryStatusColors[LibraryItemStatus.GIVE_UP],
                isExpiredWait: true,
            };
        }
        if (statusSnapshot.status === undefined) {
            return {
                name: '无状态',
                color: '#bfbfbf',
                isExpiredWait: false,
            };
        }
        return {
            name: LibraryStatusNames[statusSnapshot.status],
            color: LibraryStatusColors[statusSnapshot.status],
            isExpiredWait: false,
        };
    })();

    const createdAtMs = parseTimeMs(extra.createdAt);
    const updatedAtMs = parseTimeMs(extra.updatedAt);

    return {
        statusSnapshot,
        latestWaitReason,
        isWaitExpired: isWaitExpiredValue,
        displayStatus,
        mainScore,
        createdAtMs: Number.isNaN(createdAtMs) ? Number.MIN_SAFE_INTEGER : createdAtMs,
        updatedAtMs: Number.isNaN(updatedAtMs) ? Number.MIN_SAFE_INTEGER : updatedAtMs,
    };
}

/**
 * 当前状态统一从历史日志推导。
 */
export function getCurrentStatusSnapshot(extra: LibraryExtra): LibraryStatusSnapshot {
    const latestStatusLog = getLatestStatusLog(extra);
    if (latestStatusLog && latestStatusLog.status !== undefined) {
        if (latestStatusLog.status === LibraryItemStatus.TODO) {
            return {
                status: latestStatusLog.status,
                todoReason: (latestStatusLog.comment || '').trim(),
                todoSince: latestStatusLog.time,
            };
        }
        if (latestStatusLog.status === LibraryItemStatus.WAIT) {
            return {
                status: latestStatusLog.status,
                todoReason: '',
                waitSince: latestStatusLog.time,
            };
        }
        return {
            status: latestStatusLog.status,
            todoReason: '',
        };
    }

    return {
        status: undefined,
        todoReason: '',
    };
}

export function getCurrentStatus(extra: LibraryExtra): LibraryItemStatus | undefined {
    return getCurrentStatusSnapshot(extra).status;
}

export function getCurrentTodoReason(extra: LibraryExtra): string {
    return getCurrentStatusSnapshot(extra).todoReason;
}

/**
 * 添加状态变更日志
 */
export function addStatusLog(extra: LibraryExtra, newStatus?: LibraryItemStatus, comment?: string): LibraryExtra {
    const currentSnapshot = getCurrentStatusSnapshot(extra);
    const isSameStatus = newStatus === currentSnapshot.status;
    if (isSameStatus && !canUpdateReasonOnSameStatus(newStatus)) {
        return extra;
    }
    const normalizedComment = canUpdateReasonOnSameStatus(newStatus)
        ? (comment?.trim() || '')
        : comment;

    if (isSameStatus && newStatus === LibraryItemStatus.TODO) {
        const prevReason = currentSnapshot.todoReason;
        if (prevReason === normalizedComment) {
            return extra;
        }
    }
    if (isSameStatus && newStatus === LibraryItemStatus.WAIT) {
        const prevReason = getLatestWaitReason(extra);
        if (prevReason === normalizedComment) {
            return extra;
        }
    }

    const now = new Date().toISOString();
    const currentRound = extra.rounds[extra.currentRound];
    if (currentRound) {
        currentRound.logs.push({
            type: LibraryLogType.changeStatus,
            time: now,
            status: newStatus,
            comment: normalizedComment,
        });
    }
    // 如果状态变为完成，设置周目结束时间
    if (newStatus === LibraryItemStatus.DONE && currentRound) {
        currentRound.endTime = now;
    }

    return syncLibraryUpdatedAtFromLatestLog(extra);
}

export function getLatestWaitReason(extra: LibraryExtra): string {
    let latestWaitReason = '';
    let latestTimeMs = Number.MIN_SAFE_INTEGER;

    extra.rounds.forEach((round) => {
        round.logs.forEach((log) => {
            if (log.type !== LibraryLogType.changeStatus || log.status !== LibraryItemStatus.WAIT) {
                return;
            }

            const timeMs = new Date(log.time).getTime();
            if (Number.isNaN(timeMs)) {
                return;
            }

            if (timeMs >= latestTimeMs) {
                latestTimeMs = timeMs;
                latestWaitReason = (log.comment || '').trim();
            }
        });
    });

    return latestWaitReason;
}

export const LIBRARY_WAIT_EXPIRED_FILTER = 'wait_expired' as const;
export const LIBRARY_WAIT_EXPIRED_RULE_TEXT = '规则：搁置超过30天且未填写搁置原因，记为“鸽了”；填写搁置原因则不会进入“鸽了”。';

function getLatestStatusLog(extra: LibraryExtra): LibraryLogEntry | undefined {
    let latestStatusLog: LibraryLogEntry | undefined;
    let latestStatusMs = Number.MIN_SAFE_INTEGER;

    extra.rounds.forEach((round) => {
        round.logs.forEach((log) => {
            if (log.type !== LibraryLogType.changeStatus) {
                return;
            }

            const timeMs = new Date(log.time).getTime();
            if (Number.isNaN(timeMs)) {
                return;
            }

            if (timeMs >= latestStatusMs) {
                latestStatusMs = timeMs;
                latestStatusLog = log;
            }
        });
    });

    return latestStatusLog;
}

export function isWaitExpired(extra: LibraryExtra): boolean {
    // 规则：仅“搁置超过30天且未填写搁置原因”才视为“鸽了”。
    // 若填写了搁置原因，则一直保持“搁置”，不会进入“鸽了”。
    const latestStatusLog = getLatestStatusLog(extra);
    if (!latestStatusLog || latestStatusLog.status !== LibraryItemStatus.WAIT) return false;
    if ((latestStatusLog.comment || '').trim()) return false;
    const start = new Date(latestStatusLog.time).getTime();
    if (Number.isNaN(start)) return false;
    const monthMs = 30 * 24 * 60 * 60 * 1000;
    return (Date.now() - start) >= monthMs;
}

export function getDisplayStatusInfo(extra: LibraryExtra): {name: string; color: string; isExpiredWait: boolean} {
    const currentStatus = getCurrentStatus(extra);
    if (currentStatus === LibraryItemStatus.ARCHIVED) {
        return {
            name: LibraryStatusNames[LibraryItemStatus.ARCHIVED],
            color: LibraryStatusColors[LibraryItemStatus.ARCHIVED],
            isExpiredWait: false,
        };
    }
    if (isWaitExpired(extra)) {
        return {
            name: '鸽了',
            color: LibraryStatusColors[LibraryItemStatus.GIVE_UP],
            isExpiredWait: true,
        };
    }
    if (currentStatus === undefined) {
        return {
            name: '无状态',
            color: '#bfbfbf',
            isExpiredWait: false,
        };
    }
    return {
        name: LibraryStatusNames[currentStatus],
        color: LibraryStatusColors[currentStatus],
        isExpiredWait: false,
    };
}

/**
 * 设置时间线截断：此前历史不进入总时间线
 * 多次设置仅保留最新一条截断日志
 */
export function addTimelineCutoffLog(extra: LibraryExtra, comment?: string): LibraryExtra {
    const now = new Date().toISOString();

    for (const round of extra.rounds) {
        round.logs = round.logs.filter(log => log.type !== LibraryLogType.timelineCutoff);
    }

    const currentRound = extra.rounds[extra.currentRound];
    if (currentRound) {
        currentRound.logs.push({
            type: LibraryLogType.timelineCutoff,
            time: now,
            comment: comment?.trim() || '设置时间线断点（此前历史不计入总时间线）',
        });
    }

    return extra;
}

/**
 * 添加评分日志
 */
export function addScoreLog(
    extra: LibraryExtra,
    scoreID: string,
    score: number,
    plus: boolean = false,
    sub: boolean = false,
): LibraryExtra {
    const now = new Date().toISOString();
    const currentRound = extra.rounds[extra.currentRound];
    if (currentRound) {
        currentRound.logs.push({
            id: scoreID,
            type: LibraryLogType.score,
            time: now,
            score: score,
            scorePlus: plus,
            scoreSub: sub,
        });
    }
    return syncLibraryUpdatedAtFromLatestLog(extra);
}

/**
 * 开始新周目
 */
export function startNewRound(extra: LibraryExtra, roundName: string): LibraryExtra {
    const now = new Date().toISOString();
    
    // 结束当前周目
    const currentRound = extra.rounds[extra.currentRound];
    if (currentRound && !currentRound.endTime) {
        currentRound.endTime = now;
    }
    
    // 创建新周目
    const newRound: LibraryRound = {
        id: createLibraryRoundID(),
        name: roundName,
        logs: [{
            type: LibraryLogType.changeStatus,
            time: now,
            status: LibraryItemStatus.DOING,
            autoRoundStart: true,
            comment: buildLibraryRoundStartComment(roundName),
        }],
        startTime: now,
    };
    
    extra.rounds.push(newRound);
    extra.currentRound = extra.rounds.length - 1;

    return syncLibraryUpdatedAtFromLatestLog(extra);
}

/**
 * 设置主评分
 */
export function setMainScore(extra: LibraryExtra, scoreID: string): LibraryExtra {
    extra.mainScoreID = scoreID;
    return extra;
}

export function normalizeMainScoreSelection(extra: LibraryExtra): LibraryExtra {
    if (extra.mainScoreID) {
        const selected = extra.rounds.flatMap((round) => round.logs).find((log) => (
            log.type === LibraryLogType.score && log.id === extra.mainScoreID
        ));
        if (selected) return extra;
    }

    let latestLog: LibraryLogEntry | undefined;
    let latestRoundIndex = -1;
    let latestLogIndex = -1;
    let latestTimeMs = Number.MIN_SAFE_INTEGER;

    extra.rounds.forEach((round, roundIndex) => {
        round.logs.forEach((log, logIndex) => {
            if (log.type !== LibraryLogType.score) {
                return;
            }

            const timeMs = new Date(log.time).getTime();
            const safeTimeMs = Number.isNaN(timeMs) ? Number.MIN_SAFE_INTEGER : timeMs;
            if (
                !latestLog ||
                safeTimeMs > latestTimeMs ||
                (safeTimeMs === latestTimeMs && (
                    roundIndex > latestRoundIndex ||
                    (roundIndex === latestRoundIndex && logIndex > latestLogIndex)
                ))
            ) {
                latestLog = log;
                latestRoundIndex = roundIndex;
                latestLogIndex = logIndex;
                latestTimeMs = safeTimeMs;
            }
        });
    });

    if (!latestLog?.id) {
        delete extra.mainScoreID;
        return extra;
    }

    extra.mainScoreID = latestLog.id;
    return extra;
}

/**
 * 获取主评分
 */
export function getMainScore(extra: LibraryExtra): LibraryLogEntry | null {
    if (extra.mainScoreID) {
        for (const round of extra.rounds) {
            const selected = round.logs.find((log) => log.type === LibraryLogType.score && log.id === extra.mainScoreID);
            if (selected) return selected;
        }
    }
    let latest: LibraryLogEntry | null = null;
    let latestMs = Number.MIN_SAFE_INTEGER;
    let latestRoundIndex = -1;
    let latestLogIndex = -1;
    extra.rounds.forEach((round, roundIndex) => {
        round.logs.forEach((log, logIndex) => {
            if (log.type !== LibraryLogType.score) return;
            const parsed = new Date(log.time).getTime();
            const safeMs = Number.isNaN(parsed) ? Number.MIN_SAFE_INTEGER : parsed;
            if (
                !latest || safeMs > latestMs ||
                (safeMs === latestMs && (roundIndex > latestRoundIndex || (roundIndex === latestRoundIndex && logIndex > latestLogIndex)))
            ) {
                latest = log;
                latestMs = safeMs;
                latestRoundIndex = roundIndex;
                latestLogIndex = logIndex;
            }
        });
    });
    return latest;
}

/**
 * 获取评分显示文本
 */
export function getScoreText(score: number, plus?: boolean, sub?: boolean): string {
    const SEQ_MAIN = ["零", "差", "合", "优", "满"];
    const index = Math.max(0, Math.min(SEQ_MAIN.length - 1, score - 1));
    const sign = plus ? "+" : sub ? "-" : "";
    return `${SEQ_MAIN[index]}${sign}`;
}

/**
 * 获取评分数值显示
 */
export function getScoreDisplay(score: number, plus?: boolean, sub?: boolean): string {
    const sign = plus ? "+" : sub ? "-" : "";
    return `${score}${sign}/5`;
}

/**
 * 获取评分星标颜色
 */
export function getScoreStarColor(score: number): string {
    const value = Math.max(1, Math.min(5, score || 1));
    const scoreStarColorMap: Record<number, string> = {
        1: '#ffffff',
        2: '#52c41a',
        3: '#1677ff',
        4: '#722ed1',
        5: '#faad14',
    };
    return scoreStarColorMap[value] || '#faad14';
}

/**
 * 从多个 Library 项目中提取时间线
 */
export function extractTimeline(items: LibraryItemFull[]): TimelineEntry[] {
    const entries: TimelineEntry[] = [];
    
    for (const item of items) {
        const cutoffMs = getTimelineCutoffTime(item.extra);
        for (const round of item.extra.rounds) {
            for (const log of round.logs) {
                if (log.type === LibraryLogType.note) {
                    continue;
                }
                if (log.type === LibraryLogType.timelineCutoff) {
                    continue;
                }
                const logTimeMs = new Date(log.time).getTime();
                if (cutoffMs !== undefined && !Number.isNaN(logTimeMs) && logTimeMs < cutoffMs) {
                    continue;
                }
                entries.push({
                    time: log.time,
                    itemTitle: item.title,
                    itemId: item.taskId,
                    pictureAddress: item.extra.pictureAddress,
                    pictureAddressDetail: item.extra.pictureAddressDetail,
                    picturePreview: item.extra.picturePreview,
                    roundName: round.name,
                    logType: log.type,
                    status: log.status,
                    score: log.score,
                    scorePlus: log.scorePlus,
                    scoreSub: log.scoreSub,
                    comment: log.type === LibraryLogType.score ? undefined : log.comment,
                });
            }
        }
    }
    
    // 按时间倒序排列
    entries.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    
    return entries;
}

const LIBRARY_COVER_COLOR_SCHEMES: Array<{bg: string; text: string}> = [
    {bg: '#E3F2FD', text: '#1565C0'},
    {bg: '#E8F5E9', text: '#2E7D32'},
    {bg: '#FFF3E0', text: '#E65100'},
    {bg: '#F3E5F5', text: '#7B1FA2'},
    {bg: '#E0F7FA', text: '#00838F'},
    {bg: '#FBE9E7', text: '#BF360C'},
    {bg: '#E8EAF6', text: '#3949AB'},
    {bg: '#FCE4EC', text: '#C2185B'},
    {bg: '#F1F8E9', text: '#558B2F'},
    {bg: '#FFFDE7', text: '#F9A825'},
    {bg: '#EFEBE9', text: '#5D4037'},
    {bg: '#ECEFF1', text: '#546E7A'},
    {bg: '#E1F5FE', text: '#0277BD'},
    {bg: '#F9FBE7', text: '#9E9D24'},
    {bg: '#FFF8E1', text: '#FF8F00'},
    {bg: '#E0F2F1', text: '#00695C'},
];

export const LIBRARY_COVER_TEXT_CONFIG = {
    x: 300,
    centerY: 450,
    lineHeight: 100,
    fontSize: 90,
    fontWeight: 700,
    maxCharsPerLine: 6,
    maxLines: 2,
} as const;

export const LIBRARY_CARD_HOVER_EFFECT_CONFIG = {
    realCoverGlowOpacity: 0.26,
    realCoverShineOpacity: 0.22,
    titleBarDurationMs: 280,
    placeholderGradientDurationMs: 420,
} as const;

export function getLibraryCoverPaletteByTitle(title: string): {bg: string; text: string} {
    const value = title || '';
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
        const char = value.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    const index = Math.abs(hash) % LIBRARY_COVER_COLOR_SCHEMES.length;
    return LIBRARY_COVER_COLOR_SCHEMES[index];
}

function splitTitleForCover(title: string): string[] {
    const compact = title.replace(/\s+/g, ' ').trim();
    const {maxCharsPerLine, maxLines} = LIBRARY_COVER_TEXT_CONFIG;
    if (!compact) {
        return [];
    }
    if (compact.length <= maxCharsPerLine) {
        return [compact];
    }
    if (compact.length <= maxCharsPerLine * maxLines) {
        return [
            compact.slice(0, maxCharsPerLine),
            compact.slice(maxCharsPerLine),
        ];
    }
    return [
        compact.slice(0, maxCharsPerLine),
        `${compact.slice(maxCharsPerLine, (maxCharsPerLine * maxLines) - 1)}…`,
    ];
}

export function buildLibraryTitleCoverDataUrl(title: string): string {
    const finalTitle = title.trim();
    if (!finalTitle) {
        return '';
    }
    const palette = getLibraryCoverPaletteByTitle(finalTitle);
    const lines = splitTitleForCover(finalTitle);
    const {x, centerY, lineHeight, fontSize, fontWeight} = LIBRARY_COVER_TEXT_CONFIG;
    const firstLineY = centerY - ((lines.length - 1) * lineHeight / 2);
    const textSvg = lines
        .map((line, index) => `<text x="${x}" y="${firstLineY + (index * lineHeight)}" text-anchor="middle" dominant-baseline="middle" fill="${palette.text}" font-size="${fontSize}" font-weight="${fontWeight}" font-family="PingFang SC, Microsoft YaHei, sans-serif">${escapeXml(line)}</text>`)
        .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${palette.bg}"/><stop offset="100%" stop-color="#ffffff"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/>${textSvg}</svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function getLibraryCoverDisplayUrl(title: string, pictureAddress?: string): string {
    const saved = pictureAddress?.trim() || '';
    if (saved) {
        return saved;
    }
    return buildLibraryTitleCoverDataUrl(title || '');
}

export function getLibraryPreviewCoverUrl(extra: LibraryExtra): string {
    return (
        extra.picturePreview?.trim()
        || extra.pictureAddress?.trim()
        || ''
    );
}

export function getLibraryDetailCoverUrl(extra: LibraryExtra): string {
    return (
        extra.pictureAddressDetail?.trim()
        || extra.pictureAddress?.trim()
        || extra.picturePreview?.trim()
        || ''
    );
}

export function appendNoCacheParam(url: string): string {
    const raw = url.trim();
    if (!raw) {
        return raw;
    }
    const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    try {
        const parsed = new URL(raw, window.location.href);
        parsed.searchParams.set('__cf_bust', token);
        return parsed.toString();
    } catch {
        const separator = raw.includes('?') ? '&' : '?';
        return `${raw}${separator}__cf_bust=${encodeURIComponent(token)}`;
    }
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/**
 * 按年份分组时间线
 */
export function groupTimelineByYear(entries: TimelineEntry[]): Map<number, TimelineEntry[]> {
    const grouped = new Map<number, TimelineEntry[]>();
    
    for (const entry of entries) {
        const year = new Date(entry.time).getFullYear();
        if (!grouped.has(year)) {
            grouped.set(year, []);
        }
        grouped.get(year)!.push(entry);
    }
    
    return grouped;
}

/**
 * 格式化日期显示
 */
export function formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * 格式化日期时间显示
 */
export function formatDateTime(dateStr: string): string {
    const date = new Date(dateStr);
    return `${formatDate(dateStr)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * 获取日志类型的显示文本
 */
export function getLogTypeText(logType: LibraryLogType, status?: LibraryItemStatus): string {
    switch (logType) {
        case LibraryLogType.changeStatus:
            if (status !== undefined) {
                switch (status) {
                    case LibraryItemStatus.TODO: return '添加到等待';
                    case LibraryItemStatus.DOING: return '开始';
                    case LibraryItemStatus.DONE: return '完成';
                    case LibraryItemStatus.WAIT: return '搁置';
                    case LibraryItemStatus.GIVE_UP: return '放弃';
                    case LibraryItemStatus.ARCHIVED: return '归档';
                }
            }
            return '状态变更（无状态）';
        case LibraryLogType.score:
            return '评分';
        case LibraryLogType.note:
            return '备注';
        case LibraryLogType.timelineCutoff:
            return '时间线断点';
        case LibraryLogType.addToLibrary:
            return '添加到库';
        default:
            return '操作';
    }
}

function getTimelineCutoffTime(extra: LibraryExtra): number | undefined {
    let latestMs: number | undefined;

    for (const round of extra.rounds) {
        for (const log of round.logs) {
            if (log.type !== LibraryLogType.timelineCutoff) continue;
            const value = new Date(log.time).getTime();
            if (Number.isNaN(value)) continue;
            if (latestMs === undefined || value > latestMs) {
                latestMs = value;
            }
        }
    }

    return latestMs;
}
