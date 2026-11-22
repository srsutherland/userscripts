// ==UserScript==
// @name         Grok Download
// @namespace    http://dragonfang.tech
// @version      2026.11.21
// @description  Download content from Grok.com
// @author       dragonfang
// @match        https://grok.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=grok.com
// @grant        none
// ==/UserScript==
'use strict';

const wrapInCallout = (text, type, title='', collapsed=null) => {
    let collapser = '';
    if (collapsed !== null) {
        collapser = collapsed ? '-' : '+';
    }
    // escape '<' characters
    text = text.replace(/</g, '&lt;');
    const lines = text.split('\n');
    // prefix with directive
    lines.unshift(`> [!${type}]${collapser} ${title}`);
    return lines.join('\n> ');
};

const dateString = () => {
    const now = new Date();
    return now
        .toLocaleString('sv')
        .replace(/ (\d+):(\d+):\d+/, "-$1$2");
};


class Grok {
    /**
     * Extracts the chat ID from a Grok URL.
     * IDs are hex strings with hyphens.
     * - `https://grok.com/c/<id>`
     * - `https://grok.com/project/<proj-id>?chat=<id>`
     * @param {string|URL} [url] - defaults to current page URL
     * @returns {string|null} - Extracted chat ID, or null
     */
    static getIdFromUrl(url) {
        url = new URL(url || window.location.href);
        let id = null; // {string|null}

        // Chat
        if (url.pathname.startsWith('/c/')) {
            id = url.pathname.split('/')[2]; // [0] is ""
        }
        // Project chat
        if (url.pathname.startsWith('/project/')) {
            id = url.searchParams.get('chat');
        }
        // else
        if (!id) {
            console.warn("Not a recognized Grok URL:", url.href);
        }
        return id;
    }

    /**
     * Fetches responses for a given chat ID.
     * - `https://grok.com/rest/app-chat/conversations/<id>/responses`
     * @param {string} id - Chat ID
     * @returns {Promise<Object>} - JSON response from the API
     */
    static async fetchResponses(id) {
        const restapi = "https://grok.com/rest";
        const url = `${restapi}/app-chat/conversations/${id}/responses`;
        const r = await fetch(url);
        const j = await r.json();
        return j;
    }

    /**
     * Fetches the conversation data for the current chat.
     * @returns {Promise<Object|null>} - JSON response from the API or null if no chat ID is found
     */
    static async fetchConversationData() {
        const id = Grok.getIdFromUrl();
        if (!id) return null;

        const j = await Grok.fetchResponses(id);
        return j;
    }

    /* keys of interest in a response object:
        responseId, 
        parentResponseId,
        message,
        sender,
        createdTime,
    */

    static extractThread(responses) {
        if (!responses) return null;
        // If object with a "responses" key, extract it
        if (responses.responses) {
            responses = responses.responses;
        }
        if (!Array.isArray(responses)) {
            const msg = "Expected an array of responses, got: ";
            console.warn(msg, responses);
            return null;
        }

        const conversation = [];
        const responsesById = new Map(
            responses.map(r => [r.responseId, r])
        );

        // Start with the last response
        let r = responses.at(-1);
        while (r) {
            conversation.unshift(r);
            if (!r.parentResponseId) break;
            r = responsesById.get(r.parentResponseId);
        }

        return conversation;
    }

    static async getThread() {
        const j = await Grok.fetchConversationData();
        if (!j) return null;
        const responses = j.responses;

        return Grok.extractThread(responses);
    }

    static formatThreadAsMarkdown(thread, title) {
        if (!thread) return '';
        const toMsg_wrapIfHuman = r =>
            r.sender == 'human' ? 
                wrapInCallout(r.message, 'USER') :
                r.message;
        const blocks = thread.map(toMsg_wrapIfHuman);
        // if title is null, grab it from the page title
        if (!title) {
            title = document.title;
        }
        blocks.unshift(`# ${title}`);
        return blocks.join('\n\n');
    }
} // End class Grok



/**
 * Download data as a file.
 * Usage: Download(text[, filename]).asMd([filename[, autodate]])
 * @param {*} data - Text for asMd/asTxt, any for asJSON
 * @param {string} [filename] - Optional filename (extension optional)
 */
// Proxy lets the class be called without `new`
const Download = new Proxy(class Download {
    constructor(data, filename) {
        this.data = data;
        this.filename = filename;
    }

    /**
     * @param {string} [filename] - Optional; 
     * @param {boolean} [autodate=true] - Append datetime to filename?
     */
    asJSON(filename, autodate=true, indent=2) {
        if (filename) this.filename = filename;
        const jsonStr = JSON.stringify(this.data, null, indent);
        this._normalizeFilename("json", autodate);
        Download._save(jsonStr, "application/json", this.filename);
    }

    asMd(filename, autodate=true) {
        if (filename) this.filename = filename;
        this._normalizeFilename("md", autodate);
        Download._save(this.data, "text/markdown", this.filename);
    }

    asTxt(filename, autodate=true) {
        if (filename) this.filename = filename;
        this._normalizeFilename("txt", autodate);
        Download._save(this.data, "text/plain", this.filename);
    }

    static _save(text, mimeType, filenameWithExt) {
        const blobType = mimeType + ";charset=utf-8";
        const blob = new Blob([text], { type: blobType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filenameWithExt;

        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    _normalizeFilename(ext, autodate=true) {
        if (ext && ext.at(0) !== ".") {
            ext = "." + ext;
        }
        if (!this.filename) {
            this.filename = dateString() + (ext || ".txt");
            return;
        }
        if (autodate) {
            if (ext && this.filename.endsWith(ext)) {
                this.filename = this.filename.slice(0, -ext.length);
            }
            this.filename += "-" + dateString();
        }
        if (ext && !this.filename.endsWith(ext)) {
            this.filename += ext;
        }
    }
}, {
    apply: (target, thisArg, args) => new target(...args),
});

// Add a floating button to trigger raw json and markdown downloads
const addDownloadButtons = () => {
    const buttonContainer = document.createElement('div');
    Object.assign(buttonContainer.style, {
        position: 'fixed',
        bottom: '10px',
        right: '10px',
        zIndex: '1000',
    });

    const down_arrow = '&#x2B07;'; 

    const downloadJsonButton = Object.assign(
        document.createElement('button'), {
        innerHTML: down_arrow + 'Raw',
        title: "Download Raw JSON",
        onclick: async () => {
            const threadData = await Grok.fetchConversationData();
            const title = document.title || "grok-thread";
            if (threadData) {
                Download(threadData).asJSON(title);
            } else {
                alert("Failed to fetch Grok thread data.");
            }
        },
    });

    const downloadMdButton = Object.assign(
        document.createElement('button'), {
        innerHTML: down_arrow + 'Md',
        title: "Download as Markdown",
        onclick: async () => {
            const thread = await Grok.getThread();
            const title = document.title || "grok-thread";
            if (thread) {
                const markdown = Grok.formatThreadAsMarkdown(thread);
                Download(markdown).asMd(title);
            } else {
                alert("Failed to fetch Grok thread data.");
            }
        },
    });

    const removeLink = Object.assign(
        document.createElement('button'), {
        innerHTML: '✖',
        title: "Remove Download Buttons",
        onclick: () => {
            document.body.removeChild(buttonContainer);
        },
    });

    buttonContainer.append(downloadJsonButton, downloadMdButton, removeLink);
    document.body.appendChild(buttonContainer);

    // Watch for when the url changes and hide if it's grok.com/imagine
    window.navigation.addEventListener('navigate', (event) => {
        const url = new URL(event.destination.url);
        if (url.pathname.startsWith('/imagine')) {
            buttonContainer.style.display = 'none';
        } else {
            buttonContainer.style.display = null;
        }
    });
};

// Run the script
(function() {
    addDownloadButtons();
})();