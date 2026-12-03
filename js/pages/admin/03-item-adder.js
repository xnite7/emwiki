/* Admin panel, part 3 of 16: Add-item flow.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Item Adder System
        // ============================

        const ItemAdder = {
            modal: null,
            currentStep: 1,
            newItemData: {},
            uploadedImageUrl: null,

            // SVG icons for categories
            CATEGORY_ICONS: {
                'gears': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 3V4H9V5H10V6H11V7H12V8H13V9H14V10H15V11H16V12H17V11H19V13H18V14H17V15H18V16H19V17H20V19H19V20H17V19H16V18H15V17H14V18H13V19H11V17H12V16H11V15H10V14H9V13H8V12H7V11H6V10H5V9H4V8H3V7H2V2H7V3H8M7 5H6V4H4V5H5V6H6V7H7V8H8V9H9V10H10V11H11V12H12V13H14V12H13V11H12V10H11V9H10V8H9V7H8V6H7V5Z"/></svg>',
                'pets': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 13H8V12H9V11H14V12H15V13H16V15H17V16H18V19H17V20H16V21H13V20H12V19H11V20H10V21H7V20H6V19H5V16H6V15H7ZM6 10H7V12H6V13H5V14H4V13H3V12H2V7H3V6H5V8H7V9H8V10H10V9H11V4H10V2H7V3H6V8ZM17 10H16V12H17V13H18V14H19V13H20V12H21V8H20V7H18V8H17V3H16V2H13V4H12V9H13V10H15V9H16V8H17Z"/></svg>',
                'effects': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 20H7V19H6V18H5V17H4V12H5V10H6V9H7V8H8V9H9V11H10V9H11V5H10V4H9V3H8V2H11V3H13V4H14V5H15V6H16V7H17V9H18V16H17V18H16V19H14M12 18V17H14V16H15V14H16V10H15V8H14V7H13V11H12V13H11V14H10V15H9V14H8V11H7V12H6V16H7V17H8V18Z"/></svg>',
                'titles': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 2V9H5V7H6V5H7V4H10V18H9V19H8V20H15V19H14V18H13V4H16V5H17V7H18V9H19V2Z"/></svg>',
                'deaths': '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 2H8V1H14V2H16V3H17V4H18V5H19V7H20V14H19V16H18V20H17V21H5V20H4V16H3V14H2V8H3V5H4V4H5V3H6V2M15 5V4H13V3H9V4H7V5H6V6H5V9H4V13H5V15H6V19H8V17H10V19H12V17H14V19H16V15H17V13H18V8H17V6H16V5H15M7 8H10V11H7V8M12 11V8H15V11H12M10 13H12V15H10V13Z"/></svg>'
            },

            init() {
                this.createModal();
                this.addTriggerButton();
            },

            addTriggerButton() {
                const filterControls = DOM.get('filter-controls');
                if (!filterControls) return;

                const addItemBtn = Utils.createElement('button', {
                    id: 'add-item-btn',
                    className: 'small-btn',
                    innerHTML: '<span class="icon plus-icon"></span>Add Item',
                    onClick: () => this.openModal()
                });

                filterControls.appendChild(addItemBtn);
            },

            createModal() {
                if (this.modal) {
                    this.modal.remove();
                }

                this.modal = document.createElement('div');
                this.modal.id = 'item-adder-modal';
                this.modal.className = 'item-adder-overlay hidden';
                this.modal.innerHTML = `<div class=item-adder-container><div class=item-adder-header><h2>Add New Item</h2><button class=close-btn id=item-adder-close>×</button></div><div class=item-adder-steps><div class="active step"data-step=1><span class=step-number>1</span> <span class=step-label>Category</span></div><div class=step data-step=2><span class=step-number>2</span> 
                    <span class=step-label>Details</span></div><div class=step data-step=3><span class=step-number>3</span> <span class=step-label>Properties</span></div></div><div class=item-adder-body><div class="active step-content"id=step-1><h3>Select Category</h3><div class=category-grid>${Object.keys(state.jsData).map(cat => ` <button class=category-option data-category=${cat}>
                        <span class=category-icon>${this.CATEGORY_ICONS[cat] || this.CATEGORY_ICONS['accessories']}</span> <span class=category-name>${cat.charAt(0).toUpperCase() + cat.slice(1)}</span> <span class=category-count>${state.jsData[cat].length} items</span></button> `).join('')}</div></div><div class=step-content id=step-2><h3>Item Details</h3><div class=form-group>
                            <label>Name<strong>*</strong></label> <input type="text" id=item-name placeholder="Enter item name..."autocomplete=off></div>
                            <div class="form-group" id="image-upload-group">
                                <label>Icon<strong>*</strong></label>
                                <div class=image-upload-section>
                                    <div class=image-preview id=image-preview>
                                        <img alt=Preview id=preview-img src="" style=display:none> 
                                        <span id=preview-placeholder>No image selected</span>
                                        <button class=remove-image-btn id=remove-image style=display:none>×</button>
                                    </div>
                                    <div class=upload-tabs>
                                        <button class="active upload-tab" data-tab=upload>
                                            <svg fill=currentColor height=16 viewBox="0 0 24 24" width=16>
                                                <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"/>
                                            </svg> Upload File
                                        </button> 
                                        <button class=upload-tab data-tab=url>
                                            <svg fill=currentColor height=16 viewBox="0 0 24 24" width=16>
                                                <path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/>
                                            </svg> Enter URL
                                        </button>
                                    </div>
                                    <div class="active upload-content" id=upload-content-upload>
                                        <div class=file-upload-area>
                                            <input id=item-file-upload type=file accept=image/* style=display:none>
                                            <div class=upload-dropzone id=upload-dropzone>
                                                <svg fill=currentColor height=48 viewBox="0 0 24 24" width=48 style=opacity:.3>
                                                    <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
                                                </svg>
                                                <p>Click to select or drag & drop image here</p>
                                                <small>PNG, JPG, GIF up to 5MB</small>
                                            </div>
                                            <div class=upload-status id=upload-status style=display:none>
                                                <div class=upload-progress>
                                                    <div class=progress-bar id=upload-progress-bar></div>
                                                </div>
                                                <span id=upload-status-text>Uploading...</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div class=upload-content id=upload-content-url>
                                        <input type="text" id=item-img placeholder="imgs/category/filename.png" autocomplete=off> 
                                        <small>Enter the image URL or path</small>
                                    </div>
                                </div>
                            </div>

                            <!-- NEW: SVG Input Group (hidden by default) -->
                            <div class="form-group" id="svg-input-group" style="display: none;">
                                <label>SVG Code<strong>*</strong></label>
                                <textarea id="item-svg-input" placeholder="<svg width=&quot;230&quot; height=&quot;100&quot;...>" 
                                    rows="6" style="background: #1f2937;">
                                </textarea>
                                <small>Paste your SVG code here</small>
                                
                                <!-- SVG Preview -->
                                <div style="margin-top: 12px; padding: 12px; background: #111827; border-radius: 4px; 
                                    min-height: 80px; display: flex; align-items: center; justify-content: center;">
                                    <div id="svg-input-preview">
                                        <span style="color: #666;">SVG preview will appear here</span>
                                    </div>
                                </div>
                            </div>
                        
                        <div class=form-group><label>RAP</label> <input type="text" id=item-price placeholder="Enter price e.g.(69)"autocomplete=off></div><div class=form-group><label>Description</label> <textarea id=item-from placeholder="Obtainment method/@author/season x/tip"rows=3>
                                    </textarea> <small>Separate multiple lines with Enter</small></div><div class=form-group><label>Price/Code/Rarity</label> <textarea id=item-rarity placeholder="Code, rarity, or shop price"rows=3></textarea> <small>Separate multiple lines with Enter</small></div></div><div class=step-content id=step-3><h3>Item Properties</h3><div class=properties-grid><label class=property-toggle>
                                    <input id=item-untradable type=checkbox checked> <span>Untradable</span></label> <label class=property-toggle><input id=item-new type=checkbox> <span>New</span></label> <label class=property-toggle><input id=item-weekly type=checkbox> <span>Weekly Shop</span></label> <label class=property-toggle><input id=item-weeklystar type=checkbox> <span>Star Shop</span></label> <label class=property-toggle>
                                        <input id=item-retired type=checkbox> <span>Retired</span></label> <label class=property-toggle><input id=item-premium type=checkbox> <span>Roblox Plus</span></label></div><div class=item-preview><h4>Preview</h4>
                                            <div class=preview-card id=item-preview-card></div></div></div></div><div class=item-adder-footer><button class="small-btn ghost"id=item-adder-back style=display:none>Back</button> 
                                                <button class=small-btn id=item-adder-next>Next</button> <button class="small-btn success"id=item-adder-add style=display:none>Add Item</button></div></div>`;

                document.body.appendChild(this.modal);
                this.attachEventListeners();

            },

            attachEventListeners() {
                // Close button
                document.getElementById('item-adder-close').addEventListener('click', () => this.closeModal());

                // Category selection
                document.querySelectorAll('.category-option').forEach(btn => {
                    btn.addEventListener('click', () => {
                        this.newItemData.category = btn.dataset.category;
                        this.newItemData.isTitle = btn.dataset.category === 'titles';

                        document.querySelectorAll('.category-option').forEach(b => b.classList.remove('selected'));
                        btn.classList.add('selected');
                        document.getElementById('item-adder-next').disabled = false;
                    });
                });

                // Navigation buttons
                document.getElementById('item-adder-next').addEventListener('click', () => this.nextStep());
                document.getElementById('item-adder-back').addEventListener('click', () => this.prevStep());
                document.getElementById('item-adder-add').addEventListener('click', () => this.addItem());

                // Tab switching
                document.querySelectorAll('.upload-tab').forEach(tab => {
                    tab.addEventListener('click', (e) => {
                        const tabName = e.currentTarget.dataset.tab;
                        this.switchUploadTab(tabName);
                    });
                });

                // File upload handling
                const fileInput = document.getElementById('item-file-upload');
                const dropzone = document.getElementById('upload-dropzone');

                // Click to upload
                dropzone.addEventListener('click', () => fileInput.click());

                // File selection
                fileInput.addEventListener('change', (e) => {
                    const file = e.target.files[0];
                    if (file) {
                        this.handleFileUpload(file);
                    }
                });

                // Drag and drop
                dropzone.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    dropzone.classList.add('dragover');
                });

                dropzone.addEventListener('dragleave', () => {
                    dropzone.classList.remove('dragover');
                });

                dropzone.addEventListener('drop', (e) => {
                    e.preventDefault();
                    dropzone.classList.remove('dragover');
                    const file = e.dataTransfer.files[0];
                    if (file && file.type.startsWith('image/')) {
                        this.handleFileUpload(file);
                    }
                });

                // URL input
                const imgInput = document.getElementById('item-img');
                if (imgInput) {
                    imgInput.addEventListener('input', (e) => {
                        this.updateImagePreview(e.target.value);
                        this.uploadedImageUrl = e.target.value;
                    });
                }

                // Remove image button
                document.getElementById('remove-image').addEventListener('click', () => {
                    this.clearImage();
                });

                let out = null;
                // Close on overlay click
                this.modal.addEventListener('mousedown', (e) => {
                    out = e.target;
                });

                this.modal.addEventListener('mouseup', (e) => {
                    if (e.target === this.modal && e.target === out) {
                        out = null;
                        this.closeModal();
                    }

                    out = null;
                });
                document.getElementById('item-untradable').onchange = () => this.updatePreview();
                document.getElementById('item-new').onchange = () => this.updatePreview();
                document.getElementById('item-weekly').onchange = () => this.updatePreview();
                document.getElementById('item-weeklystar').onchange = () => this.updatePreview();
                document.getElementById('item-retired').onchange = () => this.updatePreview();
                document.getElementById('item-premium').onchange = () => this.updatePreview();
                // ESC key to close
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && !this.modal.classList.contains('hidden')) {
                        this.closeModal();
                    }
                });
            },

            toggleInputMode() {
                const isTitle = this.newItemData.isTitle;
                const imageGroup = document.getElementById('image-upload-group');
                const svgGroup = document.getElementById('svg-input-group');

                if (isTitle) {
                    // Show SVG input, hide image upload
                    imageGroup.style.display = 'none';
                    svgGroup.style.display = 'block';

                    // Setup SVG preview
                    const svgInput = document.getElementById('item-svg-input');
                    const svgPreview = document.getElementById('svg-input-preview');

                    svgInput.oninput = () => {
                        const svgCode = svgInput.value.trim();
                        if (svgCode && svgCode.startsWith('<svg')) {
                            svgPreview.innerHTML = svgCode;
                        } else {
                            svgPreview.innerHTML = '<span style="color: #666;">SVG preview will appear here</span>';
                        }
                    };

                    // Mount the SVG title builder controls (generates the
                    // default markup; replaces the old hardcoded template)
                    if (window.SvgTitleBuilder) {
                        SvgTitleBuilder.mountInItemAdder();
                    }
                } else {
                    // Show image upload, hide SVG input
                    imageGroup.style.display = 'block';
                    svgGroup.style.display = 'none';
                }
            },

            switchUploadTab(tabName) {
                // Update tab buttons
                document.querySelectorAll('.upload-tab').forEach(tab => {
                    tab.classList.toggle('active', tab.dataset.tab === tabName);
                });

                // Update content sections
                document.querySelectorAll('.upload-content').forEach(content => {
                    content.classList.toggle('active', content.id === `upload-content-${tabName}`);
                });
            },

            async handleFileUpload(file) {
                // Validate file
                if (!file.type.startsWith('image/')) {
                    ErrorHandler.showToast('Please select an image file', 'error');
                    return;
                }

                if (file.size > 10 * 1024 * 1024) { // 5MB limit
                    ErrorHandler.showToast('File size must be less than 5MB', 'error');
                    return;
                }

                // Show upload status
                const uploadStatus = document.getElementById('upload-status');
                const uploadStatusText = document.getElementById('upload-status-text');
                const progressBar = document.getElementById('upload-progress-bar');
                const dropzone = document.getElementById('upload-dropzone');

                dropzone.style.display = 'none';
                uploadStatus.style.display = 'block';
                uploadStatusText.textContent = 'Uploading...';
                progressBar.style.width = '0%';

                // Create form data
                const formData = new FormData();
                formData.append('file', file);
                // Simulate progress (since fetch doesn't provide upload progress)
                const progressInterval = setInterval(() => {
                    const currentWidth = parseFloat(progressBar.style.width);
                    if (currentWidth < 90) {
                        progressBar.style.width = (currentWidth + 10) + '%';
                    }
                }, 100);

                try {


                    // Upload to Cloudflare Images
                    const response = await fetch('/api/images/upload', {
                        method: 'POST',
                        body: formData,
                        headers: {
                            'Authorization': `Bearer ${Auth.authToken || localStorage.getItem('auth_token')}`
                        }
                    });

                    clearInterval(progressInterval);
                    progressBar.style.width = '100%';

                    if (!response.ok) {
                        throw new Error(`Upload failed: ${response.statusText}`);
                    }

                    const data = await response.json();

                    if (!data.success && !data.url) {
                        ErrorHandler.showToast(data.error || 'Upload failed', 'error');
                        return;
                    }

                    // Cloudflare Images returns { success: true, url: "...", id: "..." }
                    // Update preview with uploaded URL
                    this.uploadedImageUrl = data.url;
                    this.updateImagePreview(data.url);

                    uploadStatusText.textContent = 'Upload complete!';
                    uploadStatusText.style.color = '#2ecc71';

                    // Hide upload status after success
                    setTimeout(() => {
                        uploadStatus.style.display = 'none';
                        dropzone.style.display = 'block';
                    }, 2000);

                    ErrorHandler.showToast('Image uploaded!', 'success');

                } catch (error) {
                    clearInterval(progressInterval);
                    uploadStatusText.textContent = 'Failed to upload';
                    uploadStatusText.style.color = '#e74c3c';

                    // Reset after error
                    setTimeout(() => {
                        uploadStatus.style.display = 'none';
                        dropzone.style.display = 'block';
                    }, 3000);

                    ErrorHandler.showToast('Upload failed: ' + error.message, 'error');
                }
            },

            updateImagePreview(url) {
                const img = document.getElementById('preview-img');
                const placeholder = document.getElementById('preview-placeholder');
                const removeBtn = document.getElementById('remove-image');

                if (url) {
                    img.src = url;
                    img.style.display = 'block';
                    placeholder.style.display = 'none';
                    removeBtn.style.display = 'flex';

                    img.onerror = () => {
                        img.style.display = 'none';
                        placeholder.style.display = 'block';
                        placeholder.textContent = 'Invalid image';
                        removeBtn.style.display = 'none';
                    };
                } else {
                    this.clearImage();
                }
            },

            clearImage() {
                const img = document.getElementById('preview-img');
                const placeholder = document.getElementById('preview-placeholder');
                const removeBtn = document.getElementById('remove-image');
                const fileInput = document.getElementById('item-file-upload');
                const urlInput = document.getElementById('item-img');

                img.style.display = 'none';
                img.src = '';
                placeholder.style.display = 'block';
                placeholder.textContent = 'No image selected';
                removeBtn.style.display = 'none';
                fileInput.value = '';
                urlInput.value = '';
                this.uploadedImageUrl = null;
            },

            nextStep() {
                if (this.currentStep === 1) {
                    if (!this.newItemData.category) {
                        ErrorHandler.showToast('Please select a category', 'error');
                        return;
                    }
                    setTimeout(() => this.toggleInputMode(), 50);
                } else if (this.currentStep === 2) {
                    const name = document.getElementById('item-name').value.trim();
                    if (!name) {
                        ErrorHandler.showToast('Please enter an item name', 'error');
                        return;
                    }

                    const categoryItems = state.jsData[this.newItemData.category] || [];
                    if (categoryItems.some(item => item.name.toLowerCase() === name.toLowerCase())) {
                        ErrorHandler.showToast('An item with this name already exists in this category', 'error');
                        return;
                    }

                    this.newItemData.name = name;

                    // Handle SVG or Image based on type
                    if (this.newItemData.isTitle) {
                        const svgCode = document.getElementById('item-svg-input').value.trim();
                        if (!svgCode || !svgCode.startsWith('<svg')) {
                            ErrorHandler.showToast('Please provide valid SVG code', 'error');
                            return;
                        }
                        this.newItemData.svg = svgCode;
                        this.newItemData.img = ''; // Titles don't use img
                    } else {
                        this.newItemData.img = this.uploadedImageUrl || document.getElementById('item-img').value.trim() || '';
                        this.newItemData.svg = ''; // Regular items don't use svg
                    }

                    this.newItemData.price = document.getElementById('item-price').value.trim() || 'N/A';
                    this.newItemData.from = document.getElementById('item-from').value.trim().replace(/\n/g, '<br>') || '';
                    this.newItemData['price/code/rarity'] = document.getElementById('item-rarity').value.trim().replace(/\n/g, '<br>') || '';

                    this.updatePreview();
                }

                if (this.currentStep < 3) {
                    this.currentStep++;
                    this.updateStepDisplay();
                }
            },

            prevStep() {
                if (this.currentStep > 1) {
                    this.currentStep--;
                    this.updateStepDisplay();
                }
            },

            updateStepDisplay() {
                document.querySelectorAll('.step').forEach(step => {
                    const stepNum = parseInt(step.dataset.step);
                    step.classList.toggle('active', stepNum === this.currentStep);
                    step.classList.toggle('completed', stepNum < this.currentStep);
                });

                document.querySelectorAll('.step-content').forEach((content, index) => {
                    content.classList.toggle('active', index + 1 === this.currentStep);
                });

                document.getElementById('item-adder-back').style.display = this.currentStep > 1 ? 'inline-block' : 'none';
                document.getElementById('item-adder-next').style.display = this.currentStep < 3 ? 'inline-block' : 'none';
                document.getElementById('item-adder-add').style.display = this.currentStep === 3 ? 'inline-block' : 'none';

                if (this.currentStep === 1) {
                    document.getElementById('item-adder-next').disabled = !this.newItemData.category;
                } else {
                    document.getElementById('item-adder-next').disabled = false;
                }
            },

            updatePreview() {
                const previewCard = document.getElementById('item-preview-card');
                const item = {
                    ...this.newItemData,
                    tradable: !document.getElementById('item-untradable').checked,
                    new: document.getElementById('item-new').checked,
                    weekly: document.getElementById('item-weekly').checked,
                    weeklystar: document.getElementById('item-weeklystar').checked,
                    retired: document.getElementById('item-retired').checked,
                    premium: document.getElementById('item-premium').checked
                };

                // Handle SVG or Image display
                let imageDisplay = '';
                if (item.svg) {
                    imageDisplay = item.svg;
                } else if (item.img) {
                    imageDisplay = `<img src="${item.img}" alt="${item.name}" />`;
                } else {
                    imageDisplay = '<div style="height:80px;background:#333;"></div>';
                }

                previewCard.innerHTML = `
        <div class="item-card" style="pointer-events: none;">
            ${imageDisplay}
            <div class="item-name">${item.name}</div>
            <label class="price-label">${Utils.formatThousands(item.price) || ''}</label>
        </div>
        <div style="margin-top: 10px; font-size: 12px; color: #999;">
            <div>Category: ${this.newItemData.category}</div>
            ${item.from ? `<div>From: ${item.from.replace(/<br>/g, ', ')}</div>` : ''}
            <div style="margin-top: 5px;">
                ${item.new ? '<span class="tag-pill" style="background:#1abc9c33;color:#1abc9c;border-color:#1abc9c;margin:2px;">New</span>' : ''}
                ${item.weekly ? '<span class="tag-pill" style="background:#3498db33;color:#3498db;border-color:#3498db;margin:2px;">Weekly</span>' : ''}
                ${item.weeklystar ? '<span class="tag-pill" style="background:#f1c40f33;color:#f1c40f;border-color:#f1c40f;margin:2px;">Star</span>' : ''}
                ${item.retired ? '<span class="tag-pill" style="background:#9b59b633;color:#9b59b6;border-color:#9b59b6;margin:2px;">Retired</span>' : ''}
                ${item.premium ? '<span class="tag-pill" style="background:#e67e2233;color:#e67e22;border-color:#e67e22;margin:2px;">Roblox Plus</span>' : ''}
                ${!item.tradable ? '<span class="tag-pill" style="background:#e74c3c33;color:#e74c3c;border-color:#e74c3c;margin:2px;">Untradable</span>' : ''}
            </div>
        </div>
    `;
            },

            addItem() {
                const newItem = {
                    name: this.newItemData.name,
                    price: this.newItemData.price || 'N/A',
                    from: this.newItemData.from || '',
                    'price/code/rarity': this.newItemData['price/code/rarity'] || '',
                    tradable: !document.getElementById('item-untradable').checked,
                    new: document.getElementById('item-new').checked,
                    weekly: document.getElementById('item-weekly').checked,
                    weeklystar: document.getElementById('item-weeklystar').checked,
                    retired: document.getElementById('item-retired').checked,
                    premium: document.getElementById('item-premium').checked
                };

                // ADD THIS: Include svg field if it's a title
                if (this.newItemData.svg) {
                    newItem.svg = this.newItemData.svg;
                } else {
                    newItem.img = this.newItemData.img || '';
                }

                const category = this.newItemData.category;
                if (!state.jsData[category]) {
                    state.jsData[category] = [];
                }

                const categoryItems = state.jsData[category];
                let insertIndex = categoryItems.findIndex(item =>
                    item.name.toLowerCase() > newItem.name.toLowerCase()
                );

                if (insertIndex === -1) {
                    insertIndex = categoryItems.length;
                }

                categoryItems.splice(insertIndex, 0, newItem);
                state.allItems = Object.values(state.jsData).flat();

                // Mark as new item (not modified)
                ChangeTracker.markAsNew(newItem.name);

                // Record for undo
                UndoRedoManager.recordChange({
                    type: 'add',
                    itemName: newItem.name,
                    category: category,
                    newState: newItem
                });

                UI.renderItems();
                UI.renderShops();
                ChangeTracker.updateHighlights();

                ErrorHandler.showToast(`✓ Added "${newItem.name}" to ${category}`, 'success');

                this.closeModal();

                setTimeout(() => {
                    const newCard = document.querySelector(`[data-name="${newItem.name}"]`);
                    if (newCard) {
                        newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        newCard.style.animation = 'pulse-highlight 1s ease-in-out 3';
                    }
                }, 100);
            },
            openModal() {
                this.modal.classList.remove('hidden');
                this.currentStep = 1;
                this.newItemData = {};
                this.uploadedImageUrl = null;
                this.updateStepDisplay();

                // Reset all form fields
                document.querySelectorAll('.category-option').forEach(b => b.classList.remove('selected'));
                document.getElementById('item-name').value = '';
                document.getElementById('item-img').value = '';
                document.getElementById('item-price').value = '';
                document.getElementById('item-from').value = '';
                document.getElementById('item-rarity').value = '';
                document.getElementById('item-untradable').checked = false;
                document.getElementById('item-new').checked = true;
                document.getElementById('item-weekly').checked = false;
                document.getElementById('item-weeklystar').checked = false;
                document.getElementById('item-retired').checked = false;
                document.getElementById('item-premium').checked = false;

                // Reset upload area
                this.clearImage();
                this.switchUploadTab('upload');
                document.getElementById('upload-status').style.display = 'none';
                document.getElementById('upload-dropzone').style.display = 'block';

                requestAnimationFrame(() => {
                    this.modal.style.opacity = '1';
                });
            },

            closeModal() {
                this.modal.classList.add('hidden');
                this.modal.style.opacity = '0';
            }
        };
