#!/bin/bash

# Stop all video processing services
echo " Stopping all services..."

pkill -f "node src/server.js"
pkill -f "node src/worker.js"
pkill -f "react-scripts start"

echo " All services stopped!"
