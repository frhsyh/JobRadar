const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const jobsRoutes = require('./routes/jobsRoutes');
const matchingRoutes = require('./routes/applicationsRoutes');
const skillsRoutes = require('./routes/skillsRoutes');
const savedRoutes = require('./routes/savedRoutes');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/matching', matchingRoutes);
app.use('/api/skills', skillsRoutes);
app.use('/api/saved', savedRoutes);

// Fallback error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: 'Unexpected server error.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`JobRadar API running on port ${PORT}`));
