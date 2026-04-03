require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const { initDatabase } = require('./db/init');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const profileRoutes = require('./routes/profiles');
const listingRoutes = require('./routes/listings');
const contactRoutes = require('./routes/contacts');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Database pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

// Make pool available to routes
app.locals.pool = pool;

// Health check
app.get('/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({
      status: 'healthy',
      timestamp: result.rows[0].now,
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development'
    });
  } catch (err) {
    res.status(503).json({ status: 'unhealthy', error: err.message });
  }
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/contacts', contactRoutes);

// API docs
app.get('/api', (req, res) => {
  res.json({
    name: 'Joni Contact Form API',
    version: '1.0.0',
    endpoints: {
      auth: {
        'POST /api/auth/register': 'Register a new user',
        'POST /api/auth/login': 'Login and get JWT token',
      },
      users: {
        'GET /api/users': 'List all users (admin)',
        'GET /api/users/:id': 'Get user by ID',
        'PUT /api/users/:id': 'Update user',
        'DELETE /api/users/:id': 'Delete user',
      },
      profiles: {
        'GET /api/profiles/:userId': 'Get user profile',
        'PUT /api/profiles/:userId': 'Update profile (bio, avatar, social links)',
        'POST /api/profiles/:userId/avatar': 'Upload avatar URL',
      },
      listings: {
        'GET /api/listings': 'List all listings (with filters)',
        'GET /api/listings/:id': 'Get listing by ID',
        'POST /api/listings': 'Create new listing',
        'PUT /api/listings/:id': 'Update listing',
        'DELETE /api/listings/:id': 'Delete listing',
      },
      contacts: {
        'GET /api/contacts': 'List contact submissions',
        'POST /api/contacts': 'Submit contact form',
        'GET /api/contacts/:id': 'Get contact by ID',
        'PUT /api/contacts/:id/status': 'Update contact status',
        'DELETE /api/contacts/:id': 'Delete contact',
      }
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: `Route ${req.method} ${req.path} not found` });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal Server Error', message: err.message });
});

// Start server
async function start() {
  try {
    await initDatabase(pool);
    console.log('Database initialized successfully');
    
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/health`);
      console.log(`API docs: http://localhost:${PORT}/api`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
