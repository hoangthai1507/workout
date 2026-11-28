import { encodeUtf8Base64, decodeUtf8Base64 } from './utf8-base64.js';

export class GitHubSyncError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'GitHubSyncError';
    this.status = status;
  }
}

export function parseRepoInput(rawInput) {
  const cleaned = String(rawInput || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git\/?$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

export function createGitHubClient({
  owner,
  repo,
  branch = 'main',
  token,
  fetchImpl = globalThis.fetch,
}) {
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        cache: 'no-store',
        ...options,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(options.headers || {}),
        },
      });
    } catch {
      throw new GitHubSyncError(
        'Không có kết nối mạng. Bản nháp đã lưu an toàn trên điện thoại, hãy bấm Lưu lại khi có sóng.',
        0
      );
    }

    if (response.status === 401) {
      throw new GitHubSyncError('Mã GitHub Token không hợp lệ hoặc đã hết hạn.', 401);
    }
    if (response.status === 403) {
      throw new GitHubSyncError(
        'Token chưa được cấp quyền "Contents: Read and write" cho kho dữ liệu này.',
        403
      );
    }
    return response;
  }

  function encodeRepoPath(repoPath) {
    return String(repoPath)
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join('/');
  }

  async function getFileRecord(repoPath) {
    const safePath = encodeRepoPath(repoPath);
    const res = await request(
      `/contents/${safePath}?ref=${encodeURIComponent(branch)}`
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new GitHubSyncError(`Lỗi đọc file ${repoPath} (HTTP ${res.status}).`, res.status);
    }
    return res.json();
  }

  return {
    async verifyAccess() {
      const res = await request('');
      if (res.status === 404) {
        throw new GitHubSyncError(
          `Không tìm thấy kho "${owner}/${repo}" hoặc Token chưa có quyền truy cập.`,
          404
        );
      }
      if (!res.ok) {
        throw new GitHubSyncError(`Không thể kết nối GitHub (HTTP ${res.status}).`, res.status);
      }
      return res.json();
    },

    async fetchPlansAndLogsIndex() {
      const [plansRes, logsRes] = await Promise.all([
        request(`/contents/plans?ref=${encodeURIComponent(branch)}`),
        request(`/contents/logs?ref=${encodeURIComponent(branch)}`),
      ]);

      let planEntries = [];
      if (plansRes.status !== 404) {
        if (!plansRes.ok) {
          throw new GitHubSyncError(
            `Không đọc được thư mục plans/ (HTTP ${plansRes.status}).`,
            plansRes.status
          );
        }
        planEntries = await plansRes.json();
      }

      const logEntries =
        logsRes.status === 404
          ? []
          : logsRes.ok
            ? await logsRes.json()
            : [];

      // Fetch up to the 30 most recent plan files to avoid GitHub secondary rate limits
      const MAX_RECENT_PLANS = 30;
      const jsonPlanFiles = (Array.isArray(planEntries) ? planEntries : [])
        .filter((item) => item.name?.endsWith('.json'))
        .sort((a, b) => b.name.localeCompare(a.name))
        .slice(0, MAX_RECENT_PLANS);

      const loadedPlans = await Promise.all(
        jsonPlanFiles.map(async (item) => {
          try {
            const record = await getFileRecord(item.path);
            if (!record?.content) return null;
            return JSON.parse(decodeUtf8Base64(record.content));
          } catch {
            return null;
          }
        })
      );
      const plans = loadedPlans.filter(Boolean);

      const loggedIds = new Set(
        (Array.isArray(logEntries) ? logEntries : [])
          .filter((item) => item.name?.endsWith('.json'))
          .map((item) => item.name.replace(/\.json$/, ''))
      );

      plans.sort((a, b) => `${a.date}:${a.id}`.localeCompare(`${b.date}:${b.id}`));
      return { plans, loggedIds };
    },

    async fetchLog(planId) {
      const record = await getFileRecord(`logs/${planId}.json`);
      if (!record) return null;
      return JSON.parse(decodeUtf8Base64(record.content));
    },

    async saveLog(planId, logObject) {
      const repoPath = `logs/${planId}.json`;
      const existing = await getFileRecord(repoPath);
      const body = {
        message: `log: record workout ${planId}`,
        content: encodeUtf8Base64(`${JSON.stringify(logObject, null, 2)}\n`),
        branch,
      };
      if (existing?.sha) {
        body.sha = existing.sha;
      }

      const res = await request(`/contents/${repoPath}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new GitHubSyncError(
          `Không thể lưu kết quả lên GitHub (HTTP ${res.status}). Dữ liệu vẫn an toàn trên máy.`,
          res.status
        );
      }
      return res.json();
    },
  };
}
