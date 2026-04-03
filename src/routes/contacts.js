const express = require('express');
const { body, validationResult } = require('express-validator');
const { authenticate, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/contacts — List submissions (authenticated)
router.get('/', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  const { page = 1, limit = 20, status } = req.query;
  const offset = (page - 1) * limit;

  try {
    let query = 'SELECT * FROM contacts';
    const params = [];
    let idx = 1;

    if (status) {
      query += ` WHERE status = $${idx++}`;
      params.push(status);
    }

    query += ` ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await pool.query(query, params);

    let countQuery = 'SELECT COUNT(*) FROM contacts';
    const countParams = [];
    if (status) {
      countQuery += ' WHERE status = $1';
      countParams.push(status);
    }
    const countResult = await pool.query(countQuery, countParams);

    res.json({
      contacts: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(countResult.rows[0].count / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list contacts' });
  }
});

// POST /api/contacts — Submit contact form (public)
router.post('/', [
  body('name').trim().isLength({ min: 1, max: 255 }),
  body('email').isEmail().normalizeEmail(),
  body('message').trim().isLength({ min: 1 }),
  body('subject').optional().trim(),
  body('listing_id').optional().isUUID(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }

  const pool = req.app.locals.pool;
  const { name, email, subject, message, listing_id } = req.body;

  try {
    const result = await pool.query(`
      INSERT INTO contacts (name, email, subject, message, listing_id)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [name, email, subject || null, message, listing_id || null]);

    res.status(201).json({ message: 'Contact form submitted', contact: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit contact form' });
  }
});

// GET /api/contacts/:id
router.get('/:id', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  try {
    const result = await pool.query('SELECT * FROM contacts WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Contact not found' });
    res.json({ contact: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get contact' });
  }
});

// PUT /api/contacts/:id/status
router.put('/:id/status', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  const { status } = req.body;

  if (!['new', 'read', 'replied', 'archived'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Use: new, read, replied, archived' });
  }

  try {
    const result = await pool.query(
      'UPDATE contacts SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Contact not found' });
    res.json({ message: 'Status updated', contact: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// DELETE /api/contacts/:id
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  try {
    const result = await pool.query('DELETE FROM contacts WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Contact not found' });
    res.json({ message: 'Contact deleted', id: result.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete contact' });
  }
});

module.exports = router;
