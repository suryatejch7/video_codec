// craco.config.js - CRACO Configuration Override for Create React App
const path = require("path");

// Simple configuration for path aliases only
// Previous plugin references removed (directories didn't exist)
module.exports = {
  webpack: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
};
