const db = require('./index');

const setupDatabase = async () => {
  try {
    console.log('Setting up database schema...');

    // Create videos table
    await db.query(`
      CREATE TABLE IF NOT EXISTS videos (
        id UUID PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        original_name VARCHAR(255) NOT NULL,
        size BIGINT NOT NULL,
        uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✓ Videos table created');

    // Create tasks table
    await db.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id UUID PRIMARY KEY,
        video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
        variant VARCHAR(10) NOT NULL,
        profile VARCHAR(10) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
        progress INTEGER DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP WITH TIME ZONE,
        error_message TEXT,
        output_path VARCHAR(500)
      )
    `);
    console.log('✓ Tasks table created');

    // Create index for faster lookups
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_video_id ON tasks(video_id)
    `);
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)
    `);
    console.log('✓ Indexes created');

    console.log('Database setup complete!');
    process.exit(0);
  } catch (error) {
    console.error('Database setup failed:', error);
    process.exit(1);
  }
};

setupDatabase();
