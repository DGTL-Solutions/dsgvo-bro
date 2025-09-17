class TextRedactionApp {
    constructor() {
        this.sessionId = null;
        this.init();
    }

    async init() {
        await this.initializeSession();
        this.bindEvents();
        this.updateStatus('Bereit für Eingaben');
    }

    async initializeSession() {
        try {
            const response = await fetch('/session', {
                method: 'POST',
                credentials: 'same-origin'
            });

            const data = await response.json();
            this.sessionId = data.session_id;

            if (data.created) {
                this.showSuccess('Neue Session erstellt');
            }

            // Update session stats
            await this.updateSessionStats();

        } catch (error) {
            console.error('Fehler beim Initialisieren der Session:', error);
            this.showError('Fehler beim Initialisieren der Session');
        }
    }

    async updateSessionStats() {
        if (!this.sessionId) return;

        try {
            const response = await fetch(`/session/${this.sessionId}/stats`);
            if (response.ok) {
                const stats = await response.json();
                document.getElementById('currentSessionId').textContent = this.sessionId;

                if (stats.mapping_count > 0) {
                    this.updateStatus(`Session aktiv: ${stats.mapping_count} Mappings gespeichert`);
                }
            }
        } catch (error) {
            console.error('Fehler beim Abrufen der Session-Statistiken:', error);
        }
    }

    bindEvents() {
        // Mask form event
        document.getElementById('maskForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.maskText();
        });

        // Unmask form event
        document.getElementById('unmaskForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.unmaskText();
        });

        // Copy masked text to unmask input
        document.getElementById('maskedResult').addEventListener('dblclick', () => {
            const maskedText = document.getElementById('maskedResult').textContent;
            if (maskedText && maskedText !== 'Hier erscheint der maskierte Text...') {
                document.getElementById('maskedText').value = maskedText;
                document.getElementById('sessionIdForUnmask').value = this.sessionId;
                this.showSuccess('Text wurde kopiert. Session ID ist automatisch gesetzt.');
            }
        });

        // Auto-resize textareas
        document.querySelectorAll('textarea').forEach(textarea => {
            textarea.addEventListener('input', this.autoResize);
        });
    }

    autoResize(e) {
        const textarea = e.target;
        textarea.style.height = 'auto';
        textarea.style.height = textarea.scrollHeight + 'px';
    }

    async maskText() {
        const inputText = document.getElementById('inputText').value.trim();
        const language = document.getElementById('language').value;
        const newSession = document.getElementById('newSession').checked;

        if (!inputText) {
            this.showError('Bitte geben Sie einen Text zum Maskieren ein.');
            return;
        }

        // Create new session if requested
        if (newSession) {
            await this.initializeSession();
        }

        this.setLoading(true);
        this.updateStatus('Maskiere Text...');

        try {
            const requestBody = {
                text: inputText,
                language: language,
                session_id: this.sessionId
            };

            const response = await fetch('/mask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
                body: JSON.stringify(requestBody)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Fehler beim Maskieren des Textes');
            }

            // Update session ID if changed
            if (data.session_id) {
                this.sessionId = data.session_id;
            }

            this.displayMaskedResult(data);
            await this.updateSessionStats();
            this.updateStatus(`Text erfolgreich maskiert. ${data.mapping_count} Entitäten in Datenbank gespeichert.`);

        } catch (error) {
            this.showError(`Fehler beim Maskieren: ${error.message}`);
            this.updateStatus('Fehler beim Maskieren');
        } finally {
            this.setLoading(false);
        }
    }

    async unmaskText() {
        const maskedText = document.getElementById('maskedText').value.trim();

        if (!maskedText) {
            this.showError('Bitte geben Sie einen maskierten Text ein.');
            return;
        }

        if (!this.sessionId) {
            this.showError('Keine aktive Session. Bitte maskieren Sie zuerst einen Text.');
            return;
        }

        this.setLoading(true);
        this.updateStatus('Entmaskiere Text...');

        try {
            const response = await fetch('/unmask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    masked_text: maskedText,
                    session_id: this.sessionId
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Fehler beim Entmaskieren des Textes');
            }

            this.displayUnmaskedResult(data.text);
            this.updateStatus('Text erfolgreich mit gespeicherten Mappings entmaskiert.');

        } catch (error) {
            this.showError(`Fehler beim Entmaskieren: ${error.message}`);
            this.updateStatus('Fehler beim Entmaskieren');
        } finally {
            this.setLoading(false);
        }
    }

    async clearMappings() {
        if (!this.sessionId) {
            this.showError('Keine aktive Session');
            return;
        }

        if (confirm('Möchten Sie wirklich alle gespeicherten Mappings dieser Session löschen?')) {
            try {
                const response = await fetch(`/session/${this.sessionId}/mappings`, {
                    method: 'DELETE',
                    credentials: 'same-origin'
                });

                if (response.ok) {
                    this.showSuccess('Alle Mappings wurden gelöscht');
                    document.getElementById('mappingDisplay').style.display = 'none';
                    await this.updateSessionStats();
                } else {
                    throw new Error('Fehler beim Löschen der Mappings');
                }
            } catch (error) {
                this.showError(`Fehler: ${error.message}`);
            }
        }
    }

    displayMaskedResult(data) {
        const resultArea = document.getElementById('maskedResult');
        const mappingDisplay = document.getElementById('mappingDisplay');
        const sessionIdDisplay = document.getElementById('currentSessionId');
        const unmaskSessionId = document.getElementById('sessionIdForUnmask');

        resultArea.textContent = data.masked_text;
        resultArea.classList.add('has-content');

        if (data.mapping_count > 0) {
            mappingDisplay.style.display = 'block';
            sessionIdDisplay.textContent = this.sessionId;
            unmaskSessionId.value = this.sessionId;

            // Fetch and display mapping stats
            this.fetchAndDisplayMappings();
        } else {
            mappingDisplay.style.display = 'none';
        }

        this.showSuccess(`Text erfolgreich maskiert! ${data.mapping_count} Entitäten wurden in der Datenbank gespeichert.`);
    }

    async fetchAndDisplayMappings() {
        if (!this.sessionId) return;

        try {
            const response = await fetch(`/session/${this.sessionId}/stats`);
            if (response.ok) {
                const stats = await response.json();
                const mappingList = document.getElementById('mappingList');
                mappingList.innerHTML = `
                    <div class="mapping-item">
                        <span><i class="fas fa-database"></i> Gespeicherte Mappings: ${stats.mapping_count}</span>
                        <span class="entity-type">Session aktiv</span>
                    </div>
                    <div class="mapping-item">
                        <span><i class="fas fa-tags"></i> Verschiedene Typen: ${stats.unique_types}</span>
                    </div>
                `;
            }
        } catch (error) {
            console.error('Fehler beim Abrufen der Mappings:', error);
        }
    }

    displayUnmaskedResult(text) {
        const resultArea = document.getElementById('unmaskedResult');
        resultArea.textContent = text;
        resultArea.classList.add('has-content');
        this.showSuccess('Text erfolgreich entmaskiert!');
    }

    setLoading(isLoading) {
        const container = document.querySelector('.container');
        if (isLoading) {
            container.classList.add('loading');
        } else {
            container.classList.remove('loading');
        }
    }

    updateStatus(message) {
        document.getElementById('statusMessage').textContent = message;
    }

    showError(message) {
        this.removeMessages();
        const errorDiv = document.createElement('div');
        errorDiv.className = 'error-message';
        errorDiv.innerHTML = `<i class="fas fa-exclamation-triangle"></i> ${message}`;
        document.querySelector('.main-content').appendChild(errorDiv);

        setTimeout(() => {
            errorDiv.remove();
        }, 5000);
    }

    showSuccess(message) {
        this.removeMessages();
        const successDiv = document.createElement('div');
        successDiv.className = 'success-message';
        successDiv.innerHTML = `<i class="fas fa-check-circle"></i> ${message}`;
        document.querySelector('.main-content').appendChild(successDiv);

        setTimeout(() => {
            successDiv.remove();
        }, 3000);
    }

    removeMessages() {
        document.querySelectorAll('.error-message, .success-message').forEach(msg => {
            msg.remove();
        });
    }
}

// Global app instance
let app;

// Initialize the app when the DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    app = new TextRedactionApp();
});

// Add keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Ctrl/Cmd + Enter to submit forms
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        const activeElement = document.activeElement;
        if (activeElement.id === 'inputText') {
            document.getElementById('maskForm').dispatchEvent(new Event('submit'));
        } else if (activeElement.id === 'maskedText') {
            document.getElementById('unmaskForm').dispatchEvent(new Event('submit'));
        }
    }

    // Ctrl/Cmd + D to clear mappings
    if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        if (app && app.clearMappings) {
            app.clearMappings();
        }
    }
});