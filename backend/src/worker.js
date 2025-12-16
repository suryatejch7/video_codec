require('dotenv').config();
const PgBoss = require('pg-boss');
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const db = require('./db');

const VARIANT_CONFIGS = {
  V1: {
    container: 'mp4',
    videoCodec: 'libx264',
    audioCodec: 'aac'
  },
  V2: {
    container: 'webm',
    videoCodec: 'libvpx-vp9',
    audioCodec: 'libopus'
  }
};

const PROFILE_CONFIGS = {
  P1: { resolution: '854x480', bitrate: '1000k', label: '480p' },
  P2: { resolution: '1280x720', bitrate: '2500k', label: '720p' },
  P3: { resolution: '1920x1080', bitrate: '5000k', label: '1080p' }
};

const processVideo = async (job) => {
  const { taskId, videoId, filename, variant, profile } = job.data;
  
  console.log(`[${taskId}] Starting processing: ${variant}-${profile}`);

  try {
    await db.query(
      `UPDATE tasks 
       SET status = 'PROCESSING', progress = 10, updated_at = NOW()
       WHERE id = $1`,
      [taskId]
    );

    const variantConfig = VARIANT_CONFIGS[variant];
    const profileConfig = PROFILE_CONFIGS[profile];

    if (!variantConfig || !profileConfig) {
      throw new Error(`Invalid variant or profile: ${variant}, ${profile}`);
    }

    const inputPath = path.join(__dirname, '../uploads', filename);
    const outputFilename = `${videoId}_${variant}_${profile}.${variantConfig.container}`;
    const outputPath = path.join(__dirname, '../outputs', outputFilename);

    await new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .size(profileConfig.resolution)
        .videoBitrate(profileConfig.bitrate)
        .videoCodec(variantConfig.videoCodec)
        .audioCodec(variantConfig.audioCodec)
        .on('start', (cmd) => {
          console.log(`[${taskId}] FFmpeg command: ${cmd}`);
        })
        .on('progress', async (progress) => {
          if (progress.percent) {
            const progressPercent = Math.min(Math.floor(progress.percent), 99);
            await db.query(
              `UPDATE tasks SET progress = $1, updated_at = NOW() WHERE id = $2`,
              [progressPercent, taskId]
            );
            console.log(`[${taskId}] Progress: ${progressPercent}%`);
          }
        })
        .on('end', () => {
          console.log(`[${taskId}] Processing completed`);
          resolve();
        })
        .on('error', (err) => {
          console.error(`[${taskId}] FFmpeg error:`, err);
          reject(err);
        })
        .save(outputPath);
    });

    await db.query(
      `UPDATE tasks 
       SET status = 'COMPLETED', 
           progress = 100, 
           completed_at = NOW(),
           updated_at = NOW(),
           output_path = $1
       WHERE id = $2`,
      [`outputs/${outputFilename}`, taskId]
    );

    console.log(`[${taskId}] Task completed successfully`);

  } catch (error) {
    console.error(`[${taskId}] Task failed:`, error.message);

    await db.query(
      `UPDATE tasks 
       SET status = 'FAILED', 
           updated_at = NOW(),
           error_message = $1
       WHERE id = $2`,
      [error.message, taskId]
    );

    throw error;
  }
};

const startWorker = async () => {
  console.log('🔧 Starting worker...');

  const boss = new PgBoss({ 
    connectionString: process.env.DATABASE_URL,
    newJobCheckInterval: 500 
  });

  boss.on('error', (error) => {
    console.error('PgBoss error:', error);
  });

  await boss.start();
  console.log('✓ PgBoss connected');

  console.log('🔄 Checking for stuck tasks...');
  const stuckTasksResult = await db.query(
    `UPDATE tasks 
     SET status = 'FAILED', 
         error_message = 'Processing interrupted by server restart. Please retry.',
         updated_at = NOW()
     WHERE status = 'PROCESSING'
     RETURNING id, variant, profile`
  );
  
  if (stuckTasksResult.rows.length > 0) {
    console.log(`⚠️  Reset ${stuckTasksResult.rows.length} stuck task(s) to FAILED state`);
    stuckTasksResult.rows.forEach(task => {
      console.log(`   - Task ${task.id}: ${task.variant}-${task.profile}`);
    });
  } else {
    console.log('✓ No stuck tasks found');
  }

  const workers = [];
  const concurrentWorkers = 5;
  
  for (let i = 0; i < concurrentWorkers; i++) {
    const workerId = await boss.work('process-video', processVideo);
    workers.push(workerId);
  }
  


  process.on('SIGINT', async () => {
    console.log('\n⚠️  Shutting down worker...');
    await boss.stop();
    process.exit(0);
  });
};

startWorker().catch((error) => {
  console.error('Failed to start worker:', error);
  process.exit(1);
});
