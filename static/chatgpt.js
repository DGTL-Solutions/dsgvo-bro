class ChatGPTIntegration {
    constructor() {
        this.sessionId = null;
        this.maskedText = null;
        this.chatResponse = null;
        this.apiKey = null;
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadApiKey();
        this.initializeSession();
    }

    bindEvents() {
        // API Key input
        const apiKeyInput = document.getElementById('apiKey');
        apiKeyInput.addEventListener('input', (e) => {
            this.validateApiKey(e.target.value);
        });

        // Prompt type selector
        const promptTypeSelector = document.getElementById('promptType');
        promptTypeSelector.addEventListener('change', (e) => {
            this.handlePromptTypeChange(e.target.value);
        });

        // Remove auto-resize for fixed height textareas - they now scroll
        // This prevents the page from growing infinitely

        // Activate steps on focus
        document.getElementById('userPrompt').addEventListener('focus', () => {
            this.activateStep('step1');
        });

        document.getElementById('originalText').addEventListener('focus', () => {
            this.activateStep('step2');
        });
    }

    handlePromptTypeChange(type) {
        const promptTextarea = document.getElementById('userPrompt');
        const prompts = this.getDSGVOPrompts();

        if (type === 'custom') {
            promptTextarea.value = '';
            promptTextarea.placeholder = 'z.B. Analysiere bitte den folgenden Text und fasse ihn zusammen...';
            promptTextarea.readOnly = false;
            promptTextarea.style.background = 'white';
        } else if (prompts[type]) {
            promptTextarea.value = prompts[type];
            promptTextarea.readOnly = true;
            promptTextarea.style.background = '#f8f9fa';
            promptTextarea.classList.add('readonly');

            this.showMessage(`DSGVO-Prompt "${type}" geladen. Fügen Sie nun die Original-Kommunikation in das Textfeld unten ein.`, 'info');
        }
    }

    getDSGVOPrompts() {
        const today = new Date();
        const deadline = new Date(today);
        deadline.setDate(deadline.getDate() + 30);
        const deadlineStr = deadline.toLocaleDateString('de-DE');

        return {
            'dsgvo-anfrage': `Du bist ein hochspezialisierter Datenschutzanwalt einer renommierten Kanzlei mit umfassender Expertise in DSGVO und deutschem Datenschutzrecht. Analysiere die folgende Kommunikation und erstelle ein UMFASSENDES DSGVO-SCHREIBEN, das ALLE Betroffenenrechte geltend macht.

Das Schreiben soll ALLE folgenden Elemente in EINEM Brief enthalten:

**I. AUSKUNFTSVERLANGEN (Art. 15 DSGVO)**
- Vollständige Auskunft über ALLE gespeicherten personenbezogenen Daten
- Verarbeitungszwecke und Rechtsgrundlagen
- Kategorien personenbezogener Daten
- Empfänger/Kategorien von Empfängern (insbesondere Drittländer)
- Speicherdauer oder Kriterien für deren Festlegung
- Herkunft der Daten
- Automatisierte Entscheidungsfindung/Profiling (Art. 22 DSGVO)
- Kopie aller Daten in elektronischer Form

**II. BERICHTIGUNGSVERLANGEN (Art. 16 DSGVO)**
- Prüfung und ggf. Berichtigung unrichtiger Daten
- Vervollständigung unvollständiger Daten
- Mitteilung der Berichtigungen an alle Empfänger

**III. LÖSCHUNGSVERLANGEN (Art. 17 DSGVO)**
- HILFSWEISE (falls keine berechtigten Gründe für weitere Speicherung):
- Vollständige Löschung aller personenbezogenen Daten
- Löschung in allen Systemen, Backups, bei Auftragsverarbeitern
- Benachrichtigung aller Empfänger über die Löschung
- Schriftliche Löschbestätigung

**IV. WIDERSPRUCH (Art. 21 DSGVO)**
- Widerspruch gegen jegliche Verarbeitung zu Werbezwecken
- Widerspruch gegen Profiling und automatisierte Entscheidungen
- Widerspruch gegen Weitergabe an Dritte
- Forderung einer Unterlassungserklärung

**V. EINSCHRÄNKUNG DER VERARBEITUNG (Art. 18 DSGVO)**
- Bis zur Klärung aller Punkte: Sperrung der Daten

**FORMALE ANFORDERUNGEN:**
1. Förmliche Anrede mit Bezug auf vorherige Kommunikation
2. Identitätsnachweis-Angebot (aber Hinweis auf unverhältnismäßige Anforderungen)
3. FRIST: 30 Tage ab Zugang (bis ${deadlineStr}) gemäß Art. 12 Abs. 3 DSGVO
4. Bei Fristverlängerung: Begründungspflicht binnen eines Monats
5. Kostenfreiheit der ersten Auskunft (Art. 12 Abs. 5 DSGVO)

**RECHTSFOLGEN BEI NICHTERFÜLLUNG:**
- Beschwerde bei der zuständigen Datenschutzaufsichtsbehörde
- Verwaltungsverfahren mit Bußgeldern bis 20 Mio. EUR oder 4% des weltweiten Jahresumsatzes (Art. 83 DSGVO)
- Zivilrechtliche Schadensersatzansprüche (Art. 82 DSGVO)
- Gerichtliche Durchsetzung (Art. 79 DSGVO)
- Strafanzeige bei Datenschutzverstößen (§ 42 BDSG)

**STIL UND TON:**
- Höflich aber unmissverständlich bestimmt
- Juristische Präzision einer Top-Kanzlei
- Alle Rechtsgrundlagen vollständig zitiert
- Strukturiert mit römischen Ziffern und Unterpunkten
- Abschließende Fristsetzung mit konkretem Datum
- Unterschrift als "Betroffene Person gemäß Art. 4 Nr. 1 DSGVO"

WICHTIG:
- Verwende die maskierten Platzhalter für alle personenbezogenen Daten
- Das Schreiben soll nach Entmaskierung SOFORT versandfertig sein
- Formuliere so, als würde eine 500€/Stunde Kanzlei das Schreiben aufsetzen
- Das Schreiben soll maximal durchsetzungsstark und professionell wirken

Erstelle EIN vollständiges Schreiben, das ALLE oben genannten Punkte abdeckt!`,

        };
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
                console.log('Neue Session erstellt:', this.sessionId);
            }
        } catch (error) {
            console.error('Fehler beim Initialisieren der Session:', error);
            this.showMessage('Fehler beim Initialisieren der Session', 'error');
        }
    }

    loadApiKey() {
        const savedKey = localStorage.getItem('openai_api_key');
        if (savedKey) {
            document.getElementById('apiKey').value = savedKey;
            this.validateApiKey(savedKey);
        }
    }

    validateApiKey(key) {
        const statusElement = document.getElementById('apiStatus');

        if (key && key.startsWith('sk-') && key.length > 20) {
            this.apiKey = key;
            localStorage.setItem('openai_api_key', key);
            statusElement.textContent = 'API Key gespeichert';
            statusElement.className = 'api-status valid';
            return true;
        } else {
            this.apiKey = null;
            statusElement.textContent = 'Ungültiger API Key';
            statusElement.className = 'api-status invalid';
            return false;
        }
    }

    activateStep(stepId) {
        document.querySelectorAll('.workflow-step').forEach(step => {
            step.classList.remove('active');
        });
        document.getElementById(stepId).classList.add('active');
    }

    completeStep(stepId) {
        const step = document.getElementById(stepId);
        step.classList.add('completed');
        step.querySelector('.step-number').classList.add('completed');
    }

    showMessage(message, type = 'info') {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        messageDiv.innerHTML = `
            <i class="fas fa-${type === 'error' ? 'exclamation-triangle' : type === 'success' ? 'check-circle' : 'info-circle'}"></i>
            ${message}
        `;

        const container = document.querySelector('.left-panel');
        const firstSection = container.querySelector('.section');
        container.insertBefore(messageDiv, firstSection);

        setTimeout(() => messageDiv.remove(), 5000);
    }

    async maskText() {
        const originalText = document.getElementById('originalText').value.trim();
        const userPrompt = document.getElementById('userPrompt').value.trim();

        if (!originalText) {
            this.showMessage('Bitte geben Sie einen Text zum Maskieren ein.', 'error');
            return;
        }

        const maskBtn = document.getElementById('maskBtn');
        maskBtn.disabled = true;
        maskBtn.innerHTML = '<i class="fas fa-spinner loading-spinner"></i> Maskiere...';

        try {
            const response = await fetch('/mask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    text: originalText,
                    language: 'de',
                    session_id: this.sessionId
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Fehler beim Maskieren');
            }

            this.sessionId = data.session_id;
            this.maskedText = data.masked_text;

            // Display masked text in editable container
            const container = document.getElementById('maskedTextContainer');
            const maskedTextDiv = document.getElementById('maskedText');
            container.style.display = 'block';

            // Set the text content directly in the contenteditable div
            maskedTextDiv.textContent = this.maskedText;

            document.getElementById('sessionId').textContent = this.sessionId;

            // Complete step 2 and enable send button
            this.completeStep('step2');
            document.getElementById('sendBtn').disabled = false;

            this.showMessage(`Text erfolgreich maskiert! ${data.mapping_count} sensible Daten wurden geschützt.`, 'success');

        } catch (error) {
            this.showMessage(`Fehler beim Maskieren: ${error.message}`, 'error');
        } finally {
            maskBtn.disabled = false;
            maskBtn.innerHTML = '<i class="fas fa-mask"></i> Text Maskieren';
        }
    }

    async sendToChatGPT() {
        if (!this.apiKey) {
            this.showMessage('Bitte geben Sie einen gültigen OpenAI API Key ein.', 'error');
            return;
        }

        if (!this.maskedText) {
            this.showMessage('Bitte maskieren Sie zuerst den Text.', 'error');
            return;
        }

        const userPrompt = document.getElementById('userPrompt').value.trim();
        if (!userPrompt) {
            this.showMessage('Bitte geben Sie einen Prompt ein.', 'error');
            return;
        }

        // Get the current content from the editable masked text div
        const currentMaskedText = document.getElementById('maskedText').textContent.trim();
        if (!currentMaskedText) {
            this.showMessage('Kein maskierter Text verfügbar.', 'error');
            return;
        }

        const sendBtn = document.getElementById('sendBtn');
        sendBtn.disabled = true;
        sendBtn.innerHTML = '<i class="fas fa-spinner loading-spinner"></i> Sende an ChatGPT...';

        // Show loading in response box
        const responseBox = document.getElementById('chatResponse');
        responseBox.querySelector('.content').innerHTML = '<i class="fas fa-spinner loading-spinner"></i> Warte auf ChatGPT Antwort...';

        try {
            // Combine prompt with the current (possibly edited) masked text
            const fullPrompt = `${userPrompt}\n\n${currentMaskedText}`;

            const response = await fetch('/api/chatgpt-proxy', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    api_key: this.apiKey,
                    prompt: fullPrompt,
                    session_id: this.sessionId
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Fehler bei der ChatGPT-Anfrage');
            }

            this.chatResponse = data.response;

            // Display ChatGPT response
            responseBox.querySelector('.content').textContent = this.chatResponse;
            responseBox.querySelector('.copy-btn').style.display = 'block';

            // Enable unmask button
            document.getElementById('unmaskBtn').disabled = false;

            this.showMessage('ChatGPT Antwort erfolgreich erhalten!', 'success');

        } catch (error) {
            this.showMessage(`Fehler bei ChatGPT-Anfrage: ${error.message}`, 'error');
            responseBox.querySelector('.content').textContent = `Fehler: ${error.message}`;
        } finally {
            sendBtn.disabled = false;
            sendBtn.innerHTML = '<i class="fas fa-robot"></i> An ChatGPT senden';
        }
    }

    async unmaskResponse() {
        if (!this.chatResponse) {
            this.showMessage('Keine ChatGPT Antwort zum Entmaskieren vorhanden.', 'error');
            return;
        }

        const unmaskBtn = document.getElementById('unmaskBtn');
        unmaskBtn.disabled = true;
        unmaskBtn.innerHTML = '<i class="fas fa-spinner loading-spinner"></i> Entmaskiere...';

        try {
            const response = await fetch('/unmask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    masked_text: this.chatResponse,
                    session_id: this.sessionId
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Fehler beim Entmaskieren');
            }

            // Display unmasked response
            const container = document.getElementById('unmaskedResponseContainer');
            container.style.display = 'block';
            container.querySelector('.content').textContent = data.text;

            this.showMessage('Antwort erfolgreich entmaskiert!', 'success');

        } catch (error) {
            this.showMessage(`Fehler beim Entmaskieren: ${error.message}`, 'error');
        } finally {
            unmaskBtn.disabled = false;
            unmaskBtn.innerHTML = '<i class="fas fa-eye"></i> Antwort Entmaskieren';
        }
    }

    resetAll() {
        if (confirm('Möchten Sie wirklich alle Eingaben zurücksetzen?')) {
            // Clear all inputs
            document.getElementById('promptType').value = 'custom';
            const promptTextarea = document.getElementById('userPrompt');
            promptTextarea.value = '';
            promptTextarea.readOnly = false;
            promptTextarea.style.background = 'white';
            promptTextarea.classList.remove('readonly');
            document.getElementById('originalText').value = '';

            // Clear and hide result containers
            document.getElementById('maskedText').textContent = '';
            document.getElementById('maskedTextContainer').style.display = 'none';
            document.getElementById('unmaskedResponseContainer').style.display = 'none';

            // Reset response box
            const responseBox = document.getElementById('chatResponse');
            responseBox.querySelector('.content').textContent = 'Warte auf ChatGPT Antwort...';
            responseBox.querySelector('.content').style.color = '#6c757d';
            responseBox.querySelector('.content').style.textAlign = 'center';
            responseBox.querySelector('.content').style.paddingTop = '100px';
            responseBox.querySelector('.copy-btn').style.display = 'none';

            // Disable buttons
            document.getElementById('sendBtn').disabled = true;
            document.getElementById('unmaskBtn').disabled = true;

            // Reset steps
            document.querySelectorAll('.workflow-step').forEach(step => {
                step.classList.remove('active', 'completed');
                step.querySelector('.step-number').classList.remove('completed');
            });

            // Reset variables
            this.maskedText = null;
            this.chatResponse = null;

            // Create new session
            this.initializeSession();

            this.showMessage('Alle Eingaben wurden zurückgesetzt.', 'info');
        }
    }
}

// Utility function to copy text to clipboard
async function copyToClipboard(elementId) {
    const element = document.getElementById(elementId);
    // For contenteditable elements, get textContent directly
    const content = element.textContent || element.querySelector('.content')?.textContent;

    try {
        await navigator.clipboard.writeText(content);

        // Show feedback
        const copyBtn = element.querySelector('.copy-btn');
        const originalText = copyBtn.innerHTML;
        copyBtn.innerHTML = '<i class="fas fa-check"></i> Kopiert!';
        copyBtn.style.background = '#28a745';

        setTimeout(() => {
            copyBtn.innerHTML = originalText;
            copyBtn.style.background = '#6c757d';
        }, 2000);
    } catch (error) {
        console.error('Fehler beim Kopieren:', error);
    }
}

// Global functions for onclick handlers
let chatGPT;

function maskText() {
    chatGPT.maskText();
}

function sendToChatGPT() {
    chatGPT.sendToChatGPT();
}

function unmaskResponse() {
    chatGPT.unmaskResponse();
}

function resetAll() {
    chatGPT.resetAll();
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    chatGPT = new ChatGPTIntegration();
});