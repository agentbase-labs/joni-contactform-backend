const express = require('express');
const { body, validationResult } = require('express-validator');
const { authenticate, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/listings — List with filters
router.get('/', optionalAuth, async (req, res) => {
  const pool = req.app.locals.pool;
  const { page = 1, limit = 20, category, status = 'active', search, min_price, max_price, sort = 'newest' } = req.query;
  const offset = (page - 1) * limit;

  try {
    let conditions = ['l.status = $1'];
    const params = [status];
    let idx = 2;

    if (category) {
      conditions.push(`l.category = $${idx++}`);
      params.push(category);
    }
    if (search) {
      conditions.push(`(l.title ILIKE $${idx} OR l.description ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }
    if (min_price) {
      conditions.push(`l.price >= $${idx++}`);
      params.push(parseFloat(min_price));
    }
    if (max_price) {
      conditions.push(`l.price <= $${idx++}`);
      params.push(parseFloat(max_price));
    }

    const orderMap = {
      newest: 'l.created_at DESC',
      oldest: 'l.created_at ASC',
      price_asc: 'l.price ASC NULLS LAST',
      price_desc: 'l.price DESC NULLS LAST',
    };
    const orderBy = orderMap[sort] || orderMap.newest;

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const query = `
      SELECT l.*, u.name as seller_name
      FROM listings l
      JOIN users u ON u.id = l.user_id
      ${where}
      ORDER BY ${orderBy}
      LIMIT $${idx++} OFFSET $${idx}
    `;
    params.push(parseInt(limit), parseInt(offset));

    const result = await pool.query(query, params);

    // Count
    const countQuery = `SELECT COUNT(*) FROM listings l ${where}`;
    const countResult = await pool.query(countQuery, params.slice(0, -2));

    res.json({
      listings: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(countResult.rows[0].count / limit)
      }
    });
  } catch (err) {
    console.error('List listings error:', err);
    res.status(500).json({ error: 'Failed to list listings' });
  }
});

// GET /api/listings/:id
router.get('/:id', optionalAuth, async (req, res) => {
  const pool = req.app.locals.pool;
  try {
    const result = await pool.query(`
      SELECT l.*, u.name as seller_name, u.email as seller_email
      FROM listings l
      JOIN users u ON u.id = l.user_id
      WHERE l.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Listing not found' });
    }

    res.json({ listing: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get listing' });
  }
});

// POST /api/listings
router.post('/', authenticate, [
  body('title').trim().isLength({ min: 1, max: 255 }),
  body('description').optional().trim(),
  body('category').optional().trim(),
  body('price').optional().isFloat({ min: 0 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }

  const pool = req.app.locals.pool;
  const { title, description, category, price, currency, tags, images, metadata } = req.body;

  try {
    const result = await pool.query(`
      INSERT INTO listings (user_id, title, description, category, price, currency, tags, images, metadata)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `, [
      req.user.id, title, description || null, category || null,
      price || null, currency || 'USD',
      tags || [], JSON.stringify(images || []), JSON.stringify(metadata || {})
    ]);

    res.status(201).json({ message: 'Listing created', listing: result.rows[0] });
  } catch (err) {
    console.error('Create listing error:', err);
    res.status(500).json({ error: 'Failed to create listing' });
  }
});

// PUT /api/listings/:id
router.put('/:id', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;

  try {
    // Verify ownership
    const check = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Listing not found' });
    if (check.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { title, description, category, price, currency, status, tags, images, metadata } = req.body;
    const fields = [];
    const values = [];
    let idx = 1;

    if (title !== undefined) { fields.push(`title = $${idx++}`); values.push(title); }
    if (description !== undefined) { fields.push(`description = $${idx++}`); values.push(description); }
    if (category !== undefined) { fields.push(`category = $${idx++}`); values.push(category); }
    if (price !== undefined) { fields.push(`price = $${idx++}`); values.push(price); }
    if (currency !== undefined) { fields.push(`currency = $${idx++}`); values.push(currency); }
    if (status !== undefined) { fields.push(`status = $${idx++}`); values.push(status); }
    if (tags !== undefined) { fields.push(`tags = $${idx++}`); values.push(tags); }
    if (images !== undefined) { fields.push(`images = $${idx++}`); values.push(JSON.stringify(images)); }
    if (metadata !== undefined) { fields.push(`metadata = $${idx++}`); values.push(JSON.stringify(metadata)); }

    if (fields.length === 0) return res.status(400).json({ error: 'No fields to update' });

    fields.push(`updated_at = NOW()`);
    values.push(req.params.id);

    const result = await pool.query(
      `UPDATE listings SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    res.json({ message: 'Listing updated', listing: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update listing' });
  }
});

// DELETE /api/listings/:id
router.delete('/:id', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  try {
    const check = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Listing not found' });
    if (check.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await pool.query('DELETE FROM listings WHERE id = $1', [req.params.id]);
    res.json({ message: 'Listing deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete listing' });
  }
});

module.exports = router;
