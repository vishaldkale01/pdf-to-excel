require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const apiRoutes = require('./routes/api');
const logger = require('./logs/logger');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from 'public' directory
app.use(express.static('public'));

app.use('/api', apiRoutes);

app.get('/', (req, res) => {
    res.json({ message: 'PDF to Excel Automation API is running.' });
});

app.use((err, req, res, next) => {
    logger.error('Unhandled error: ' + err.stack);
    res.status(500).json({ error: 'Internal Server Error' });
});

const server = app.listen(PORT, () => {
    logger.info('Server started on port ' + PORT);
    console.log('Server started on port ' + PORT);
});

server.on('error', (error) => {
    logger.error('Server error: ' + error.message);
    if (error.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use.`);
    }
});

process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception: ' + err.stack);
    console.error('Uncaught Exception: ', err.message);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at: ' + promise + ' reason: ' + reason);
    console.error('Unhandled Rejection at: ', promise, ' reason: ', reason);
});

// Periodic logging to keep the process alive
setInterval(() => {
    // logger.info('Heartbeat - Server is alive'); 
}, 3600000); // Once per hour