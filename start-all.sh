#!/bin/bash

# Start Video Processing System
echo "🚀 Starting Video Processing System..."

# Check and stop existing processes
echo "🔍 Checking for existing processes..."
pkill -f "node src/server.js" 2>/dev/null && echo "   Stopped existing backend server"
pkill -f "node src/worker.js" 2>/dev/null && echo "   Stopped existing worker process"
pkill -f "react-scripts start" 2>/dev/null && echo "   Stopped existing frontend"
sleep 1

# Start backend server
cd /media/surya/Shared/Code/algohire/algohire/backend
echo "📡 Starting backend server..."
node src/server.js > /tmp/backend.log 2>&1 &
BACKEND_PID=$!

# Wait a bit for backend to start
sleep 2

# Check if backend started successfully
if ! ps -p $BACKEND_PID > /dev/null; then
    echo " Backend failed to start. Check /tmp/backend.log for details"
    exit 1
fi

# Start worker
echo "⚙️  Starting worker process..."
node src/worker.js > /tmp/worker.log 2>&1 &
WORKER_PID=$!

# Start frontend
cd /media/surya/Shared/Code/algohire/algohire/frontend
echo " Starting frontend..."
npm start > /tmp/frontend.log 2>&1 &
FRONTEND_PID=$!

echo ""
echo "   All services started!"
echo "   Backend: http://localhost:3001 (PID: $BACKEND_PID)"
echo "   Worker: Processing videos (PID: $WORKER_PID)"
echo "   Frontend: http://localhost:3000 (PID: $FRONTEND_PID)"
echo ""
echo "📋 Logs:"
echo "   Backend: /tmp/backend.log"
echo "   Worker: /tmp/worker.log"
echo "   Frontend: /tmp/frontend.log"
echo ""
echo "Press Ctrl+C to stop all services"

# Wait for Ctrl+C
trap "echo '\n Stopping all services...'; kill $BACKEND_PID $WORKER_PID $FRONTEND_PID 2>/dev/null; exit" INT
wait
