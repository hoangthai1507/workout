import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGitHubClient,
  GitHubSyncError,
  parseRepoInput,
} from '../app/core/github-client.js';
import { encodeUtf8Base64, decodeUtf8Base64 } from '../app/core/utf8-base64.js';

test('parseRepoInput accepts owner/repo and full GitHub URLs', () => {
  assert.deepEqual(parseRepoInput('thai/workout'), { owner: 'thai', repo: 'workout' });
  assert.deepEqual(parseRepoInput('https://github.com/thai/workout.git/'), {
    owner: 'thai',
    repo: 'workout',
  });
  assert.equal(parseRepoInput('invalid-single-word'), null);
});

test('fetchPlansAndLogsIndex loads UTF-8 plans and handles missing logs folder cleanly', async () => {
  const samplePlan = {
    id: '2026-11-29-push',
    date: '2026-11-29',
    title: 'Push — Ngực & Vai',
    exercises: [],
  };

  const mockFetch = async (url) => {
    if (url.includes('/contents/plans?')) {
      return new Response(
        JSON.stringify([{ name: '2026-11-29-push.json', path: 'plans/2026-11-29-push.json' }]),
        { status: 200 }
      );
    }
    if (url.includes('/contents/logs?')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (url.includes('/contents/plans/2026-11-29-push.json?')) {
      return new Response(
        JSON.stringify({ content: encodeUtf8Base64(JSON.stringify(samplePlan)) }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const client = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'pat_123',
    fetchImpl: mockFetch,
  });

  const result = await client.fetchPlansAndLogsIndex();
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0].title, 'Push — Ngực & Vai');
  assert.equal(result.loggedIds.size, 0);
});

test('saveLog performs idempotent PUT by attaching latest sha when log already exists', async () => {
  const putPayloads = [];
  let existingSha = null;

  const mockFetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    if (method === 'GET' && url.includes('/contents/logs/2026-11-29-push.json')) {
      if (!existingSha) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify({ sha: existingSha }), { status: 200 });
    }
    if (method === 'PUT' && url.includes('/contents/logs/2026-11-29-push.json')) {
      const body = JSON.parse(options.body);
      putPayloads.push(body);
      existingSha = 'sha_after_first_save';
      return new Response(JSON.stringify({ content: { sha: existingSha } }), { status: 200 });
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  const client = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'pat_123',
    fetchImpl: mockFetch,
  });

  await client.saveLog('2026-11-29-push', { status: 'partial', session_note: 'Lần 1' });
  await client.saveLog('2026-11-29-push', { status: 'completed', session_note: 'Lần 2 tiếng Việt' });

  assert.equal(putPayloads.length, 2);
  assert.equal(putPayloads[0].sha, undefined);
  assert.equal(putPayloads[1].sha, 'sha_after_first_save');
  const secondSaved = JSON.parse(decodeUtf8Base64(putPayloads[1].content));
  assert.equal(secondSaved.session_note, 'Lần 2 tiếng Việt');
});

test('verifyAccess translates network failure and 401 into clear Vietnamese GitHubSyncError', async () => {
  const offlineClient = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    token: 'pat',
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    },
  });

  await assert.rejects(
    () => offlineClient.verifyAccess(),
    (err) => err instanceof GitHubSyncError && err.status === 0 && err.message.includes('mạng')
  );

  const unauthClient = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    token: 'bad_pat',
    fetchImpl: async () => new Response('{}', { status: 401 }),
  });

  await assert.rejects(
    () => unauthClient.verifyAccess(),
    (err) => err instanceof GitHubSyncError && err.status === 401 && err.message.includes('Token')
  );
});
