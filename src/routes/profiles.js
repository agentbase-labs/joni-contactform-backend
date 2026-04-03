const express = require('express');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/profiles/:userId
router.get('/:userId', async (req, res) => {
  const pool = req.app.locals.pool;
  try {
    const result = await pool.query(`
      SELECT p.*, u.name, u.email
      FROM profiles p
      JOIN users u ON u.id = p.user_id
      WHERE p.user_id = $1
    `, [req.params.userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    res.json({ profile: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get profile' });
  }
});

// PUT /api/profiles/:userId
router.put('/:userId', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  
  if (req.user.id !== req.params.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { bio, avatar_url, phone, location, website, social_links } = req.body;

  try {
    const fields = [];
    const values = [];
    let idx = 1;

    if (bio !== undefined) { fields.push(`bio = $${idx++}`); values.push(bio); }
    if (avatar_url !== undefined) { fields.push(`avatar_url = $${idx++}`); values.push(avatar_url); }
    if (phone !== undefined) { fields.push(`phone = $${idx++}`); values.push(phone); }
    if (location !== undefined) { fields.push(`location = $${idx++}`); values.push(location); }
    if (website !== undefined) { fields.push(`website = $${idx++}`); values.push(website); }
    if (social_links !== undefined) { fields.push(`social_links = $${idx++}`); values.push(JSON.stringify(social_links)); }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    fields.push(`updated_at = NOW()`);
    values.push(req.params.userId);

    const result = await pool.query(
      `UPDATE profiles SET ${fields.join(', ')} WHERE user_id = $${idx} RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    res.json({ message: 'Profile updated', profile: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/profiles/:userId/avatar
router.post('/:userId/avatar', authenticate, async (req, res) => {
  const pool = req.app.locals.pool;
  
  if (req.user.id !== req.params.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { avatar_url } = req.body;
  if (!avatar_url) {
    return res.status(400).json({ error: 'avatar_url is required' });
  }

  try {
    const result = await pool.query(
      'UPDATE profiles SET avatar_url = $1, updated_at = NOW() WHERE user_id = $2 RETURNING *',
      [avatar_url, req.params.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    res.json({ message: 'Avatar updated', profile: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update avatar' });
  }
});

module.exports = router;
