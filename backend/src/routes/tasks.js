const express = require('express');
const path = require('path');
const db = require('../db');

const router = express.Router();

router.get('/:videoId', async (req, res, next) => {
  try {
    const { videoId } = req.params;
    
    const result = await db.query(
      `SELECT id, video_id, variant, profile, status, progress, 
              created_at, completed_at, error_message, output_path
       FROM tasks 
       WHERE video_id = $1 
       ORDER BY created_at`,
      [videoId]
    );

    const tasks = result.rows.map(task => ({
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
    }));

    res.json(tasks);
  } catch (error) {
    next(error);
  }
});

router.get('/download/:taskId', async (req, res, next) => {
  try {
    const { taskId } = req.params;
    
    const result = await db.query(
      `SELECT status, output_path FROM tasks WHERE id = $1`,
      [taskId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const task = result.rows[0];

    if (task.status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Task not completed yet' });
    }

    if (!task.output_path) {
      return res.status(404).json({ error: 'Output file not found' });
    }

    const filePath = path.join(__dirname, '../../', task.output_path);
    res.download(filePath, path.basename(filePath), (err) => {
      if (err) {
        console.error('Download error:', err);
        next(err);
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/:taskId/retry', async (req, res, next) => {
  try {
    const { taskId } = req.params;
    const PgBoss = require('pg-boss');
    
    const result = await db.query(
      `SELECT t.*, v.filename 
       FROM tasks t 
       JOIN videos v ON t.video_id = v.id 
       WHERE t.id = $1`,
      [taskId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const task = result.rows[0];

    if (task.status !== 'FAILED') {
      return res.status(400).json({ error: 'Can only retry failed tasks' });
    }

    await db.query(
      `UPDATE tasks 
       SET status = 'QUEUED', 
           progress = 0, 
           error_message = NULL, 
           updated_at = NOW()
       WHERE id = $1`,
      [taskId]
    );

    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL });
    await boss.start();
    
    await boss.send('process-video', {
      taskId: task.id,
      videoId: task.video_id,
      filename: task.filename,
      variant: task.variant,
      profile: task.profile
    });
    
    await boss.stop();

    res.json({ success: true, message: 'Task requeued for processing' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
