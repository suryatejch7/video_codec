const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const PgBoss = require('pg-boss');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '../../uploads'));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const videoId = uuidv4();
    req.videoId = videoId; 
    cb(null, `${videoId}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExts = ['.mp4', '.mov', '.webm'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type.'));
    }
  }
});

router.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (!req.body.variants) {
      return res.status(400).json({ error: 'No variants specified' });
    }

    const variants = JSON.parse(req.body.variants);
    const videoId = req.videoId;
    const filename = req.file.filename;

    await db.query(
      `INSERT INTO videos (id, filename, original_name, size, uploaded_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [videoId, filename, req.file.originalname, req.file.size]
    );

    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL });
    await boss.start();

    const taskIds = [];
    for (const variantConfig of variants) {
      const taskId = uuidv4();
      
      await db.query(
        `INSERT INTO tasks (id, video_id, variant, profile, status, progress, created_at)
         VALUES ($1, $2, $3, $4, 'QUEUED', 0, NOW())`,
        [taskId, videoId, variantConfig.variant, variantConfig.profile]
      );

      await boss.send('process-video', {
        taskId,
        videoId,
        filename,
        variant: variantConfig.variant,
        profile: variantConfig.profile
      });

      taskIds.push(taskId);
    }

    await boss.stop();

    res.json({
      success: true,
      videoId,
      taskIds,
      message: `Video uploaded. ${taskIds.length} task(s) created.`
    });

  } catch (error) {
    next(error);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const videosResult = await db.query(
      `SELECT id, filename, original_name, size, uploaded_at 
       FROM videos 
       ORDER BY uploaded_at DESC`
    );

    const videos = [];
    for (const video of videosResult.rows) {
      const tasksResult = await db.query(
        `SELECT id, video_id, variant, profile, status, progress, 
                created_at, completed_at, error_message, output_path
         FROM tasks 
         WHERE video_id = $1 
         ORDER BY created_at`,
        [video.id]
      );

      videos.push({
        video: {
          id: video.id,
          filename: video.filename,
          originalName: video.original_name,
          size: video.size,
          uploadedAt: video.uploaded_at
        },
        tasks: tasksResult.rows.map(task => ({
          id: task.id,
          videoId: task.video_id,
          variant: task.variant,
          profile: task.profile,
          status: task.status,
          progress: task.progress,
          createdAt: task.created_at,
          completedAt: task.completed_at,
          errorMessage: task.error_message,
          outputPath: task.output_path
        }))
      });
    }

    res.json(videos);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
