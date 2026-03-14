const logger = require('../logs/logger');

class NormalizationService {
    
    /**
     * Clean and normalize data records according to strict schema and rules
     * @param {Array} data - Raw data extracted from PDF
     * @returns {Array} - Cleaned and normalized data
     */
    static normalizeRecords(data) {
        if (!data || !Array.isArray(data)) return [];

        const cleanedData = [];
        const seenKeys = new Set();

        data.forEach((record) => {
            let normalized = {
                'date': this.formatDate(record['date']),
                'police_station': this.trim(record['police_station']),
                'district': this.trim(record['district'] || 'Unknown'),
                'fir_no': this.formatFir(record['fir_no']),
                'complainant': this.trim(record['complainant']),
                'complainant_mobile': this.trim(record['complainant_mobile']),
                'accused_name': this.formatAccusedName(record['accused_name']),
                'distance_from_ps': this.trim(record['distance_from_ps']),
                'location': this.trim(record['location']),
                'cattle_desc': this.trim(record['cattle_desc']),
                'vehicle_desc': this.trim(record['vehicle_desc']),
                'property_value': this.trim(record['property_value']),
                'io_name': this.trim(record['io_name']),
                'io_rank': this.trim(record['io_rank']),
                'io_no': this.trim(record['io_no']),
                'officer_name': this.trim(record['officer_name']),
                'officer_rank': this.trim(record['officer_rank']),
                'officer_no': this.trim(record['officer_no']),
                'sections': this.trim(record['sections']),
                'pdf_source': record['pdf_source'] || ''
            };

            // 2. Deduplication Check (FIR + PS + Date-without-time)
            const dateOnly = (normalized['date'] || '').split(' ')[0];
            const uniqueKey = `${normalized['fir_no']}_${normalized['police_station']}_${dateOnly}`.toLowerCase();
            if (seenKeys.has(uniqueKey)) {
                logger.info(`Skipping duplicate record: ${uniqueKey}`);
                return;
            }
            seenKeys.add(uniqueKey);
            cleanedData.push(normalized);
        });

        // 3. Re-assign Serial Numbers (Optional if used for display)
        return cleanedData;
    }

    static trim(val) {
        if (val === null || val === undefined) return '';
        let str = String(val).trim();
        
        // Remove characters at start/end that are NOT alphanumeric and NOT Devanagari consonants/vowels
        // \u0905-\u0939: Consonants and independent vowels
        // \u0966-\u096F: Devanagari digits
        // This effectively strips floating vowel signs (like \u0947 'े') and punctuation noise
        str = str.replace(/^[^a-zA-Z0-9\u0905-\u0939\u0966-\u096F]+/, '')
                 .replace(/[^a-zA-Z0-9\u0905-\u0939\u0966-\u096F]+$/, '');
        
        // Specific cleanup for "Alias" and other artifact-related terms
        const lowerStr = str.toLowerCase();
        if (lowerStr === 'alias' || lowerStr === 'null' || lowerStr === 'undefined') return '';
        if (str.startsWith('Alias')) str = str.replace(/^Alias\s+/, '');
        
        return str;
    }

    static formatDate(dateStr) {
        if (!dateStr) return '';
        // Basic pattern matching for common formats to force DD/MM/YYYY HH:mm
        // If it's already in a reasonable format, we just trim it. 
        // Real logic would parse and re-format, but here we enforce strings.
        const trimmed = this.trim(dateStr);
        // Simple regex to check if it has time, if not add 00:00
        if (trimmed && !trimmed.includes(':') && trimmed.match(/\d{2}[\/\-]\d{2}[\/\-]\d{4}/)) {
            return `${trimmed} 00:00`;
        }
        return trimmed;
    }

    static formatFir(fir) {
        if (!fir) return '';
        // Ensure numeric + slash only (e.g., 328/2025)
        const formatted = String(fir).replace(/[^\d/]/g, '');
        return formatted;
    }

    static formatAccusedName(name) {
        const trimmed = this.trim(name);
        if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
            return "अनोळखी";
        }
        return trimmed;
    }

    static extractNumericCattle(val) {
        if (!val) return '';
        const str = String(val);
        // Extract digits only (handles "50 KG", "2 बैल", "दोन" was handled in parser)
        const match = str.match(/\d+/);
        return match ? parseInt(match[0]) : '';
    }
}

module.exports = NormalizationService;
