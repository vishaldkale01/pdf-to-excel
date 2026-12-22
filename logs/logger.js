const { createLogger, format, transports } = require('winston');

const directory = process.env.LOG_DIR || __dirname;
const logger = createLogger({
    format: format.combine(format.timestamp(), format.json()),
    transports: [
        new transports.File({ dirname: directory, filename: 'processing.log' }),
        new transports.File({ dirname: directory, filename: 'error.log', level: 'error' }),
        new transports.File({
            dirname: directory,
            filename: 'master_merge.log',
            format: format(info => info.event === 'master_merge' ? info : false)()
        })
    ]
});

logger.logProcessing = (file, records, errors, status, details = {}) => {
    logger.log(status === 'Failed' ? 'error' : 'info', 'PDF processing', {
        event: 'processing', file, records, errors, status, ...details
    });
};

logger.logMasterMerge = (file, added, status, details = {}) => {
    logger.log(status === 'Failed' ? 'error' : 'info', 'Master merge', {
        event: 'master_merge', file, added, status, ...details
    });
};

module.exports = logger;
