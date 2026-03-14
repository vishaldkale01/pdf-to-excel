const moment = require('moment'); // For robust date parsing
const logger = require('../logs/logger');

class ValidationService {

  // Rule 1: Remove empty rows
  static cleanEmptyRows(data) {
    if(!data || !Array.isArray(data)) return [];
    return data.filter(row => {
        // A row is considered empty if all its keys have falsy values (or empty strings)
        return Object.values(row).some(val => val !== null && val !== undefined && String(val).trim() !== '');
    });
  }

  // Rule 2 & 5: Auto trim whitespace & remove special invisible characters
  static cleanStringFields(data) {
    return data.map(row => {
        const cleanedRow = {};
        for (const [key, value] of Object.entries(row)) {
            if (typeof value === 'string') {
                // Remove zero-width spaces, non-breaking spaces, control characters, and trim
                cleanedRow[key] = value.replace(/[\u200B-\u200D\uFEFF]/g, '')
                                       .replace(/\u00A0/g, ' ')
                                       .replace(/[\r\n]+/g, ' ')
                                       .trim();
            } else {
                cleanedRow[key] = value;
            }
        }
        return cleanedRow;
    });
  }

  // Rule 3: Numeric stored as text detection/conversion
  static convertNumericStrings(data) {
    return data.map(row => {
         const newRow = {};
         for (const [key, value] of Object.entries(row)) {
             if (typeof value === 'string') {
                 // Basic check if string is purely numeric (allowing decimals)
                 const potentialNum = Number(value.replace(/,/g, '')); // handle comma separated numbers
                 if (!isNaN(potentialNum) && value.trim() !== '') {
                      // We might not want to convert things like zip codes or phone numbers,
                      // but for general tabular data, conversion is often desired.
                      // Depending on strictness, we apply it. 
                      newRow[key] = potentialNum;
                 } else {
                     newRow[key] = value;
                 }
             } else {
                 newRow[key] = value;
             }
         }
         return newRow;
    });
  }

  // Rule 4: Invalid date format detection
  static validateDates(data, dateColumns = []) {
      const errors = [];
      const cleanedData = data.map((row, index) => {
          const newRow = { ...row };
          dateColumns.forEach(dateCol => {
               if (row[dateCol]) {
                   // Support the strict format requested by the user
                   const m = moment(row[dateCol], ['DD/MM/YYYY HH:mm', 'DD/MM/YYYY', 'YYYY-MM-DD HH:mm'], true);
                   if (!m.isValid()) {
                       errors.push('Row ' + (index + 1) + ': Invalid date format in column ' + dateCol + ' -> ' + row[dateCol]);
                   }
               }
          });
          return newRow;
      });
      return { cleanedData, errors };
  }
  
  // Rule 6: Required Column Validation
  static validateRequiredColumns(data, requiredColumns = []) {
      const errors = [];
      data.forEach((row, index) => {
          requiredColumns.forEach(col => {
              if (row[col] === undefined || row[col] === null || String(row[col]).trim() === '') {
                  errors.push('Row ' + (index + 1) + ': Missing required column ' + col);
              }
          });
      });
      return errors;
  }

  // Rule 7: Duplicate detection (within the current dataset)
  static removeDuplicates(data, uniqueKeyColumns = []) {
      if (uniqueKeyColumns.length === 0) return { pristineData: data, duplicatesRemoved: 0 };
      
      const seen = new Set();
      const pristineData = data.filter(row => {
          // Create a composite key based on specified columns
          const key = uniqueKeyColumns.map(col => row[col]).join('|||');
          if (seen.has(key)) {
              return false; // Remove true duplicate
          }
          seen.add(key);
          return true;
      });
      
      return { pristineData, duplicatesRemoved: data.length - pristineData.length };
  }

  // Main Orchestrator for cleaning parsed data before Excel generation
  static processExtractedData(rawData, config = {}) {
     const { requiredColumns = [], dateColumns = [], uniqueKeyColumns = [] } = config;
     let processingErrors = [];

     let cleaned = this.cleanEmptyRows(rawData);
     cleaned = this.cleanStringFields(cleaned);
     cleaned = this.convertNumericStrings(cleaned);
     
     const reqColErrors = this.validateRequiredColumns(cleaned, requiredColumns);
     processingErrors.push(...reqColErrors);

     const { cleanedData: dateCleaned, errors: dateErrors } = this.validateDates(cleaned, dateColumns);
     cleaned = dateCleaned;
     processingErrors.push(...dateErrors);

     const { pristineData, duplicatesRemoved } = this.removeDuplicates(cleaned, uniqueKeyColumns);
     cleaned = pristineData;
     
     if (duplicatesRemoved > 0) {
         logger.info('Removed ' + duplicatesRemoved + ' duplicate rows internally during validation.');
     }

     return {
         validData: cleaned,
         errors: processingErrors,
         isValidForMaster: processingErrors.length === 0 
     };
  }

}

module.exports = ValidationService;