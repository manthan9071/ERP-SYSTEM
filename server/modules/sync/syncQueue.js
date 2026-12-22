const { ENV } = require('../../config/env');
const { getDb } = require('../../config/prisma');
const { executeSyncJob } = require('./syncEngine');

let bullQueue = null;
let bullWorker = null;
let schedulerInterval = null;
let queueMode = 'in_process'; // 'bullmq_redis' | 'in_process'

async function initSyncQueue() {
  if (ENV.REDIS_URL) {
    try {
      const { Queue, Worker } = require('bullmq');
      const IORedis = require('ioredis');
      const connection = new IORedis(ENV.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
      await connection.connect();

      bullQueue = new Queue('google-sheets-sync', {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 200
        }
      });

      bullWorker = new Worker(
        'google-sheets-sync',
        async (job) => {
          const { syncJobId } = job.data;
          await executeSyncJob(syncJobId);
        },
        { connection, concurrency: 2 }
      );

      bullWorker.on('failed', async (job, err) => {
        if (job?.data?.syncJobId) {
          const db = getDb();
          await db.syncJob.update({
            where: { id: job.data.syncJobId },
            data: {
              status: job.attemptsMade < (job.opts.attempts || 3) ? 'Retrying' : 'Failed',
              attempt: job.attemptsMade,
              errorMessage: err.message
            }
          }).catch(() => {});
        }
      });

      queueMode = 'bullmq_redis';
      console.log('[SyncQueue] BullMQ + Redis worker active');
    } catch (err) {
      console.warn('[SyncQueue] Redis unavailable, using in-process async job queue:', err.message);
      bullQueue = null;
      queueMode = 'in_process';
    }
  } else {
    queueMode = 'in_process';
    console.log('[SyncQueue] Using in-process async sync queue (set REDIS_URL for BullMQ/Redis)');
  }

  // Start 10-minute background scheduler (checks due data sources every 60s)
  startBackgroundScheduler();
}

async function enqueueDataSourceSync({ dataSourceId, jobType = 'incremental', triggeredBy = 'Scheduler' }) {
  const db = getDb();
  const source = await db.googleDataSource.findUnique({ where: { id: dataSourceId } });
  if (!source) throw new Error('GoogleDataSource not found');

  const syncJob = await db.syncJob.create({
    data: {
      dataSourceId: source.id,
      companyId: source.companyId,
      jobType,
      status: 'Queued',
      attempt: 1,
      maxAttempts: 3,
      triggeredBy
    }
  });

  if (bullQueue) {
    const bullJob = await bullQueue.add(`sync-${source.id}`, { syncJobId: syncJob.id });
    await db.syncJob.update({
      where: { id: syncJob.id },
      data: { bullJobId: String(bullJob.id) }
    });
    return syncJob;
  }

  // In-process async background execution with exponential retry (never blocks HTTP response)
  setImmediate(() => runInProcessWithRetry(syncJob.id, 1, 3));
  return syncJob;
}

async function runInProcessWithRetry(syncJobId, attempt, maxAttempts) {
  const db = getDb();
  try {
    await db.syncJob.update({ where: { id: syncJobId }, data: { attempt } });
    await executeSyncJob(syncJobId);
  } catch (err) {
    if (attempt < maxAttempts) {
      await db.syncJob.update({
        where: { id: syncJobId },
        data: { status: 'Retrying', attempt, errorMessage: err.message }
      }).catch(() => {});
      const delayMs = Math.pow(2, attempt - 1) * 5000;
      setTimeout(() => runInProcessWithRetry(syncJobId, attempt + 1, maxAttempts), delayMs);
    }
  }
}

function startBackgroundScheduler() {
  if (schedulerInterval) clearInterval(schedulerInterval);
  schedulerInterval = setInterval(async () => {
    try {
      const db = getDb();
      const sources = await db.googleDataSource.findMany({ where: { autoSync: true } });
      const now = Date.now();
      for (const s of sources) {
        if (s.status === 'Syncing' || s.status === 'Paused') continue;
        const intervalMs = (s.syncIntervalMinutes || ENV.DEFAULT_SYNC_INTERVAL_MINUTES || 10) * 60 * 1000;
        const lastMs = s.lastSyncAt ? new Date(s.lastSyncAt).getTime() : 0;
        const nextMs = s.nextSyncAt ? new Date(s.nextSyncAt).getTime() : lastMs + intervalMs;
        if (now >= nextMs) {
          await enqueueDataSourceSync({
            dataSourceId: s.id,
            jobType: 'incremental',
            triggeredBy: 'Scheduler (10m)'
          });
        }
      }
    } catch (err) {
      console.warn('[SyncScheduler] Check error:', err.message);
    }
  }, 60 * 1000);
}

function getQueueStatus() {
  return {
    mode: queueMode,
    redisConfigured: Boolean(ENV.REDIS_URL),
    defaultIntervalMinutes: ENV.DEFAULT_SYNC_INTERVAL_MINUTES
  };
}

module.exports = {
  initSyncQueue,
  enqueueDataSourceSync,
  getQueueStatus
};
