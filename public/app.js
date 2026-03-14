document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const fileList = document.getElementById('file-list');
    const processActions = document.getElementById('process-actions');
    const uploadBtn = document.getElementById('upload-btn');
    const resultsList = document.getElementById('results-list');
    const refreshBtn = document.getElementById('refresh-results');
    const masterCard = document.getElementById('master-file-card');
    const downloadMaster = document.getElementById('download-master');

    let selectedFiles = [];

    // --- Drag and Drop ---
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.add('dragging'), false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.remove('dragging'), false);
    });

    dropZone.addEventListener('drop', handleDrop, false);

    function handleDrop(e) {
        const dt = e.dataTransfer;
        const files = dt.files;
        handleFiles(files);
    }

    fileInput.addEventListener('change', (e) => handleFiles(e.target.files));

    function handleFiles(files) {
        const newFiles = Array.from(files).filter(f => 
            f.type === 'application/pdf' || 
            f.name.toLowerCase().endsWith('.pdf') || 
            f.name.toLowerCase().endsWith('.zip')
        );

        if (newFiles.length > 0) {
            selectedFiles = [...selectedFiles, ...newFiles];
            updateFileListView();
            processActions.classList.remove('hidden');
        }
    }

    function updateFileListView() {
        fileList.innerHTML = '';
        fileList.classList.remove('hidden');
        
        selectedFiles.forEach((file, index) => {
            const item = document.createElement('div');
            item.className = 'file-item';
            item.innerHTML = `
                <div class="file-info">
                    <h4>${file.name}</h4>
                    <p>${(file.size / 1024).toFixed(1)} KB</p>
                </div>
                <button class="btn-icon delete-file" data-index="${index}">
                    <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></button>
                </button>
            `;
            fileList.appendChild(item);
        });

        document.querySelectorAll('.delete-file').forEach(btn => {
            btn.onclick = (e) => {
                const idx = parseInt(e.currentTarget.dataset.index);
                selectedFiles.splice(idx, 1);
                updateFileListView();
                if (selectedFiles.length === 0) {
                    processActions.classList.add('hidden');
                    fileList.classList.add('hidden');
                }
            };
        });
    }

    // --- Upload ---
    uploadBtn.onclick = async () => {
        if (selectedFiles.length === 0) return;

        const formData = new FormData();
        selectedFiles.forEach(file => formData.append('files', file));
        
        // Get selected master mode
        const masterMode = document.querySelector('input[name="master-mode"]:checked').value;
        formData.append('masterMode', masterMode);

        uploadBtn.disabled = true;
        uploadBtn.textContent = 'Processing... This may take a while (OCR)';
        showToast('Processing started. Please wait...', 'info');

        try {
            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData
            });

            const result = await response.json();
            
            if (response.ok) {
                showToast('All files processed successfully!', 'success');
                selectedFiles = [];
                updateFileListView();
                processActions.classList.add('hidden');
                fileList.classList.add('hidden');
                loadResults();
            } else {
                showToast(result.error || 'Upload failed', 'error');
            }
        } catch (err) {
            showToast('Network error occurred', 'error');
            console.error(err);
        } finally {
            uploadBtn.disabled = false;
            uploadBtn.textContent = 'Process All Files';
        }
    };

    // --- Fetch Results ---
    async function loadResults() {
        try {
            const res = await fetch('/api/results');
            const data = await res.json();

            const masterSection = document.getElementById('master-file-card').parentElement;
            // Clear old master cards if any (we'll reconstruct them)
            const oldMasterCards = masterSection.querySelectorAll('.master-card');
            oldMasterCards.forEach(c => c.remove());

            if (data.masterFiles && data.masterFiles.length > 0) {
                data.masterFiles.forEach(file => {
                    const mCard = document.createElement('div');
                    mCard.className = 'master-card';
                    mCard.innerHTML = `
                        <div class="card-info">
                            <div class="icon-excel"><svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg></div>
                            <div>
                                <h3>Master File (${file.split('_')[0]})</h3>
                                <p>${file}</p>
                            </div>
                        </div>
                        <a href="/api/download/${file}" class="btn-secondary">Download Master</a>
                    `;
                    masterSection.insertBefore(mCard, document.getElementById('results-list'));
                });
            }

            if (data.results && data.results.length > 0) {
                resultsList.innerHTML = '';
                data.results.forEach(file => {
                    const card = document.createElement('div');
                    card.className = 'result-card';
                    card.innerHTML = `
                        <div class="card-info" style="margin-bottom: 1rem;">
                            <div class="icon-excel"><svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg></div>
                            <h4 style="font-size: 0.9rem; word-break: break-all;">${file}</h4>
                        </div>
                        <a href="/api/download/${file}" class="btn-secondary" style="display: block; text-align: center;">Download Excel</a>
                    `;
                    resultsList.appendChild(card);
                });
            }
        } catch (err) {
            console.error('Failed to load results:', err);
        }
    }

    refreshBtn.onclick = loadResults;
    loadResults(); // Initial load

    function showToast(msg, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = msg;
        document.getElementById('toast-container').appendChild(toast);
        setTimeout(() => toast.classList.add('show'), 100);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 500);
        }, 4000);
    }
});

// Toast CSS
const style = document.createElement('style');
style.textContent = `
#toast-container { position: fixed; bottom: 2rem; right: 2rem; z-index: 1000; display: grid; gap: 0.75rem; }
.toast { background: var(--glass-bg); backdrop-filter: blur(10px); border: 1px solid var(--glass-border); padding: 1rem 1.5rem; border-radius: 12px; color: white; box-shadow: 0 4px 12px rgba(0,0,0,0.5); transform: translateX(120%); transition: transform 0.3s ease; font-size: 0.9rem; }
.toast.show { transform: translateX(0); }
.toast-success { border-left: 4px solid var(--secondary); }
.toast-error { border-left: 4px solid #f43f5e; }
.toast-info { border-left: 4px solid var(--primary); }

.radio-label { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; font-size: 0.9rem; color: var(--text-muted); transition: color 0.2s; }
.radio-label:hover { color: white; }
.radio-label input { accent-color: var(--primary); width: 1.1rem; height: 1.1rem; }
`;
document.head.appendChild(style);
