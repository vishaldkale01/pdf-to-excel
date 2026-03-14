const NormalizationService = require('./services/normalizationService');

const mockData = [{
    'io_name': 'VIIAYSING SHRIRANG ZAKARDE',
    'officer_name': 'Abhishek Wasudevrao Andhare',
    'complainant': 'ए एस आय विजय श्रीरंग ळाकडे',
    'officer_no': '16301000',
    'officer_rank': 'SI (Sub-Inspector)',
    'complainant_mobile': '91-9822673707'
}];

console.log(NormalizationService.normalizeRecords(mockData));
