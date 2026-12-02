// ==UserScript==
// @name         Sean's Really Swell Hacker Tools
// @namespace    http://srsutherland.dev
// @version      2026.12.01.1
// @author       srsutherland
// @description  A collection of tools for "hacking" websites and data to make javascript more convenient
// @match        *://*/*
// @icon         https://avatars.githubusercontent.com/u/12262958?v=4
// @tag          utilities
// @grant        none
// ==/UserScript==

(function() {
    'use strict'
    // The longer this goes, the more I realize I'm just reimplementing lodash piecemeal
    const SRS = {};

    // eslint-disable-next-line no-redeclare
    /* global GM_info, unsafeWindow */ // For Tampermonkey editor
    SRS.version = GM_info.script.version;

    if (window.srs) {
        // Already loaded from another script instance; compare semvers
        // Can't parseint here because the final version part may have letters
        const existingVersion = window.srs.version
        const thisVersion = SRS.version
        // first three are YYYY.MM.DD, then optional build/patch.
        // Compare the date parts first,
        // then iff equal, compare the build/patch part lexically, with undefined < defined
        const compareVersions = (a, b) => {
            if (a === b) return 0;
            if (a === undefined) return -1;
            if (b === undefined) return 1;
            // This just works
            return a.localeCompare(b, "en", { numeric: true });
        };

        const isNewer = compareVersions(thisVersion, existingVersion) > 0;
        

        if (!isNewer) {
            console.info(
                `SRS version ${SRS.version} is not newer than existing version ${window.srs.version}.`
            );
            return;
        }
        console.info(
            `SRS version ${SRS.version} is newer than existing version ${window.srs.version}. ` +
            `Overriding existing SRS.`
        );
    }

    SRS.alphabet = "abcdefghijklmnopqrstuvwxyz".split("");
    SRS.ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

    /**
     * Get a list of all global variables in the current window
     * (not all defined!).
     * 
     * (i.e., non-function, writable, enumerable, and configurable)
     * @see https://stackoverflow.com/a/52693392/2443695
     * @returns {string[]} - An array of global variable names
     */
    SRS.globals = () => {
        return Object.keys(window).filter(
            k => {
                const d = Object.getOwnPropertyDescriptor(window, k);
                // is a value which is writable, enumerable, and configurable
                const isWECV = d && d.writable && d.enumerable && d.configurable && 'value' in d;
                // non-null, non-function value
                const isValue = isWECV && d.value != null && typeof d.value !== 'function';
                return isValue;
            }
        )
    }

    /**
     * Get the Chrome DevTools command history
     * @returns {Array} - An array of console history entries
     */
    SRS.devtoolsHistory = () => {
        const history = JSON.parse(localStorage.getItem('console-history'))
        if (!history) {
            console.warn("Open DevTools on this DevTools (ctrl+shift+j) and run:") 
            console.warn(
                `%cJSON.parse(localStorage.getItem('console-history'))`,
                "background: rgba(120, 120, 120, 0.3); border: 1px solid darkgrey; padding: 4px;"
            )
            return []
        }
        return history
    }

    /**
     * Get a file-safe date string for use in filenames.
     * Uses the format YYYY-MM-DD-HHMM
     * @param {Date} date - (opt) Date object; defaults to current date/time
     * @returns {string} - A string like "2025-04-13-1530"
     */
    SRS.fileSafeDatestring = (date) => 
        (date || new Date()).toLocaleString('sv').replace(/ (\d+):(\d+):\d+/, "-$1$2")
    
    // Note: The following functions are intentionally self-contained to allow for easy reuse without dependencies
    /**
     * Download text as a file.
     * @param {string} text - The text to download
     * @param {string} filename - Optional filename (without extension)
     * @param {boolean} autodate - Append current datetime to filename? (default: true)
     */
    SRS.download = (text, filename, autodate=true) => {
        const datestring = (new Date()).toLocaleString('sv').replace(/ (\d+):(\d+):\d+/, "-$1$2");

        if (filename === undefined) {
            filename = datestring;
        } else if (autodate) {
            filename += "-" + datestring;
        }

        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');

        a.href = url;
        a.download = filename + ".txt";

        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    /**
     * Download a JS object as a 2-space indented JSON file.
     * @param {Object} exportObj - The JSON object to download
     * @param {string} filename - Optional filename (without extension)
     * @param {boolean} autodate - Append the current datetime to filename? (default: true)
     */
    SRS.downloadJSON = (exportObj, filename, autodate=true) => {
        const datestring = (new Date()).toLocaleString('sv').replace(/ (\d+):(\d+):\d+/, "-$1$2");

        if (filename === undefined) {
            filename = datestring;
        } else {
            if (filename.endsWith(".json")) {
                filename = filename.slice(0, -5)
            }
            if (autodate) {
                filename += "-" + datestring;
            }
        }
        const json = JSON.stringify(exportObj, null, 2);
        const blob = new Blob([json], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');

        a.href = url;
        a.download = filename + ".json";

        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    /**
     * Upload a JSON file and parse its contents.
     * @see modified from https://stackoverflow.com/a/67531239
     * @returns {Promise<Object>} - The parsed JSON object.
     */
    SRS.getJsonUpload = async () => {
        const inputFileElem = document.createElement('input');
        inputFileElem.setAttribute('type', 'file');
        inputFileElem.setAttribute('accept', '.json');
        const picked = new Promise(resolve => {
            inputFileElem.addEventListener("change", () => resolve(inputFileElem.files[0]));
            inputFileElem.addEventListener("cancel", () => resolve(undefined));
        });
        inputFileElem.click();
        const file = await picked;
        if (!file) return;
        return JSON.parse(await file.text());
    }

    /**
     * Output an element's outerHTML as an indented, opinionated-format string.
     * @param {Element} element - html element to stringify 
     * @param {number} indent - (opt) spaces per indent level; defaults to 2 
     * @param {number} indentLevel - (opt) recursive indent level; leave it at 0
     * @returns string
     */
    SRS.elementToString = function elementToString(element, indent = 2, indentLevel = 0) {
        if (element === undefined || element === null || !(element instanceof Element)) {
            throw new TypeError(`elementToString: param "element" must be of type Element`)
        }
        let output = '';
        const padding = ' '.repeat(indent * indentLevel);
    
        // Clone the element and get its outer HTML...
        const outerHTML = element.cloneNode().outerHTML
        // ...then split to get opening and closing tags
        const [openingTag, closingTag] = outerHTML.split(/(?=<\/)/); // lookahead trick
    
        const computedStyle = window.getComputedStyle(element);
        let isInline = computedStyle.display === 'inline';
        // Or if it's a <p> element with no attributes
        isInline = isInline || (element.tagName === 'P' && element.attributes.length === 0);
        // If inline with single text node, append the entire outer HTML
        const onlyChildIsText = element.childNodes.length === 1 && element.childNodes[0].nodeType === 3;
        const writeAsInline = isInline && onlyChildIsText;
        const onlyChildIsWhitespace = onlyChildIsText && !element.childNodes[0].nodeValue?.trim();
    
        if (writeAsInline || element.childNodes.length === 0) {
            output += padding + element.outerHTML;
        } else if (onlyChildIsWhitespace) {
            output += padding + openingTag + ' ' + closingTag;
        } else {
            // Otherwise, process child nodes recursively with increased indentation
            output += padding + openingTag
            element.childNodes.forEach(child => {
                if (child.nodeType === 1) {  
                    // Element node
                    output += '\n' + elementToString(child, indent, indentLevel + 1);
                } else if (child.nodeType === 3 && child.nodeValue.trim()) {  
                    // Text node with non-whitespace content
                    output += '\n' + padding + ' '.repeat(indent) + child.nodeValue.trim();
                }
            });
            // Append closing tag (if exists) in a new line with the current indentation
            if (closingTag) {
                output += '\n' + padding + closingTag;
            }
        }
    
        return output;
    }

    /**
     * Download an element's HTML as a file.
     * Uses `SRS.elementToString()` to format.
     * @see {@link SRS.elementToString}
     * @param {Element} element - The element to download
     * @param {string} filename - The filename to download as (optional)
     * @param {boolean} autodate - Whether to append the current date to the filename (default: true)
     */
    SRS.downloadHtml = (element, filename, autodate=true) => {
        const datestring = SRS.fileSafeDatestring();
        if (filename === undefined) {
            if (element.id) {
                filename = element.id;
            } else if (element.classList.length > 0) {
                filename = [...element.classList].join(".")
            }
        }
        if (filename === undefined) {
            filename = datestring;
        } else {
            if (filename.endsWith(".html")) {
                filename = filename.slice(0, -5)
            }
            if (autodate) {
                filename += "-" + datestring;
            }
        }
        const text = SRS.elementToString(element);
        const dataStr = "data:text/plain;charset=utf-8," + encodeURIComponent(text);
        const downloadAnchorNode = document.createElement('a');
        downloadAnchorNode.setAttribute("href",     dataStr);
        downloadAnchorNode.setAttribute("download", filename + ".html");
        document.body.appendChild(downloadAnchorNode); // required for firefox
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
    }

    /**
     * Guess a file extension (without the dot) from a MIME type / Content-Type header.
     * Unlisted image/audio/video/font types fall back to the subtype as-is (image/tiff -> "tiff").
     * @param {string} contentType - e.g. "image/png" or "text/html; charset=utf-8"
     * @returns {string|undefined} - e.g. "png", or undefined if unknown
     */
    SRS.extensionFromContentType = (contentType) => {
        const type = (contentType || "").split(";")[0].trim().toLowerCase();
        if (SRS.extensionFromContentType.map[type]) {
            return SRS.extensionFromContentType.map[type];
        }
        const [kind, sub] = type.split("/");
        const isMedia = ["image", "audio", "video", "font"].includes(kind);
        return isMedia && /^[a-z0-9]+$/.test(sub) ? sub : undefined;
    }

    // MIME type -> extension, for SRS.extensionFromContentType
    SRS.extensionFromContentType.map = {
        "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
        "image/avif": "avif", "image/bmp": "bmp", "image/svg+xml": "svg",
        "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico",
        "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav",
        "video/mp4": "mp4", "video/webm": "webm",
        "font/woff": "woff", "font/woff2": "woff2", "font/ttf": "ttf", "font/otf": "otf",
        "text/plain": "txt", "text/html": "html", "text/css": "css", "text/csv": "csv",
        "text/javascript": "js", "application/javascript": "js",
        "application/json": "json", "application/pdf": "pdf", "application/zip": "zip",
        "application/xml": "xml", "text/xml": "xml",
    };

    /**
     * Download every URL in `items` into a folder picked with the File System Access API.
     * The folder picker needs a user click, so when called from the console this waits
     * for the next click on the page.
     * Names that are already taken (in this run or in the folder) get a -1, -2, ... suffix.
     * Names without an extension get one guessed from the response's Content-Type.
     * @example
     * const r = await SRS.downloadAllToFolder(urls, { folder: "icons", rename: n => n.replace("-multi-size", "") });
     * await SRS.downloadAllToFolder(r.failed, { dirHandle: r.dirHandle, folder: "icons" }); // retry, no picker
     * @param {Iterable<string|{url: string, name?: string}>} items
     *      URLs or {url, name} objects (can be mixed; async iterables work too)
     * @param {Object} opts - (opt) options
     * @param {Function} opts.rename
     *      (opt) (name, url, index) => filename; return a falsy value to skip.
     *      Runs before fetching, so `name` is the {name} given or the last part of the URL
     * @param {number} opts.interval
     *      (opt) ms to wait between downloads (default: 300)
     * @param {string} opts.folder
     *      (opt) subfolder to create inside the picked folder (default: none)
     * @param {string} opts.startIn
     *      (opt) where the picker opens (default: "downloads")
     * @param {FileSystemDirectoryHandle} opts.dirHandle
     *      (opt) already-picked folder; skips the picker
     * @returns {Promise<{ok: string[], failed: Array, dirHandle: FileSystemDirectoryHandle}>}
     *   - Saved filenames, failed items (in their original form, so they can be retried), and the folder
     */
    SRS.downloadAllToFolder = async (items, opts = {}) => {
        const { rename, interval = 300, folder, startIn = "downloads" } = opts;
        if (typeof items === "string") {
            items = [items]; // otherwise we'd download each character
        }

        let root = opts.dirHandle;
        if (!root) {
            // showDirectoryPicker() needs transient user activation, which the console doesn't give.
            if (!navigator.userActivation?.isActive) {
                console.log("SRS.downloadAllToFolder: click anywhere on the page to pick a folder");
                await new Promise(resolve => document.addEventListener("click", resolve, { once: true }));
            }
            root = await showDirectoryPicker({ mode: "readwrite", startIn });
        }
        const dir = folder ? await root.getDirectoryHandle(folder, { create: true }) : root;

        // Last path segment of the URL, without the query string
        const nameFromUrl = (url) => {
            const last = new URL(url, location.href).pathname.split("/").filter(Boolean).pop();
            return last ? decodeURIComponent(last) : undefined;
        };
        // getFileHandle() throws on slashes, and Windows rejects the rest
        const sanitize = (name) => name.replace(/[\\/:*?"<>|]/g, "_");
        const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        const hasExtension = (name) => /\.[a-z0-9]{1,5}$/i.test(name);

        const fileExists = async (name) => {
            try {
                await dir.getFileHandle(name);
                return true;
            } catch (e) {
                if (e.name === "NotFoundError") return false;
                if (e.name !== "TypeMismatchError") throw e;
                return true; // it's a folder; treat as existing
            }
        };

        // Lowercased, since Windows filenames are case-insensitive
        const usedNames = new Set();
        // name.ext -> name-1.ext -> name-2.ext ... until it's free in both this run and the folder
        const uniqueName = async (name) => {
            const dot = name.lastIndexOf(".");
            const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
            for (let n = 0; ; n++) {
                const candidate = n ? `${base}-${n}${ext}` : name;
                if (usedNames.has(candidate.toLowerCase())) continue;
                if (!await fileExists(candidate)) {
                    usedNames.add(candidate.toLowerCase());
                    return candidate;
                }
            }
        };

        const ok = [];
        const failed = [];
        let index = 0;
        let fetchedAny = false;
        for await (const item of items) {
            const i = index++;
            const url = typeof item === "string" ? item : item?.url;
            if (!url) {
                console.warn(`SRS.downloadAllToFolder: item ${i} has no url:`, item);
                failed.push(item);
                continue;
            }
            try {
                let name = item?.name || nameFromUrl(url) || `file-${i}`;
                if (rename) {
                    name = await rename(name, url, i);
                    if (!name) {
                        console.log(`${url}: skipped`);
                        continue;
                    }
                }

                // Only wait between actual fetches (skipped items don't count)
                if (fetchedAny) await sleep(interval);
                fetchedAny = true;

                const res = await fetch(url);
                if (!res.ok) {
                    console.warn(`${name}: HTTP ${res.status}`);
                    failed.push(item);
                    continue;
                }
                if (!hasExtension(name)) {
                    const ext = SRS.extensionFromContentType(res.headers.get("content-type"));
                    if (ext) name += "." + ext;
                }
                name = await uniqueName(sanitize(name));

                const fh = await dir.getFileHandle(name, { create: true });
                const w = await fh.createWritable();
                await w.write(await res.blob());
                await w.close();
                ok.push(name);
                console.log(`${name}: ok`);
            } catch (e) {
                console.error(`${url}:`, e);
                failed.push(item);
            }
        }
        console.log(`SRS.downloadAllToFolder: done (${ok.length} ok, ${failed.length} failed)`);
        return { ok, failed, dirHandle: root };
    }

    /**
     * Copy text to clipboard
     * @see https://stackoverflow.com/a/46118025
     * @param {string} text - The text to copy
     * @returns {string} - The original text (for chaining)
     */
    SRS.copyToClipboard = (text) => {
        const dummy = document.createElement("textarea");
        document.body.appendChild(dummy);
        dummy.value = text;
        dummy.select();
        // execCommand is deprecated; TODO look into alternative
        document.execCommand("copy");
        document.body.removeChild(dummy);
        return text;
    }

    /** 
     * Add lines of CSS to `<style id="srs-css">` in document head
     * @param {string} css - The CSS to add
     */
    SRS.style = (css) => {
        // look for style#srs-css
        let style = document.querySelector("style#srs-css");
        if (!style) {
            style = document.createElement("style");
            style.id = "srs-css";
            document.head.appendChild(style);
        } else {
            style.textContent += "\n/* *** */\n";
        }
        style.textContent += css;
    }

    /**
     * Set the max-width of an element and center it
     * @param {Element} element 
     * @param {string} width - CSS width value (default: "35em")
     */
    SRS.maxWidth = (element, width="35em") => {
        if (typeof width === "number") {
            width = `${width}em`
        }
        element.style.maxWidth = width;
        element.style.marginLeft = "auto";
        element.style.marginRight = "auto";
    }

    /**
     * Return the best guess for the page's main main text element
     * @returns {Element} - The element guessed to be the main article
     */
    SRS.guessMainArticle = function () {
        const setMaxWidthFunc = (e) => (width) => SRS.maxWidth(e, width)
        // If there's an article element, use that
        const article = document.querySelector("article");
        if (article) {
            article.setMaxWidth = setMaxWidthFunc(article);
            return article;
        }
        // Next, try the element with the most paragraphs
        const paragraphs = [...document.querySelectorAll("p")];
        const grouped = paragraphs.reduce((acc, item) => {
            const key = item.parentElement
            if (!acc.has(key)) {
                acc.set(key, [])
            }
            acc.get(key).push(item)
            return acc
        }, new Map())
        if (grouped.size === 0) {
            throw new Error("SRS.guessMainArticle: could not guess main article");
        }
        const elementWithMostPs = [...grouped.entries()].sort((a, b) => b[1].length - a[1].length)[0][0]
        elementWithMostPs.setMaxWidth = setMaxWidthFunc(elementWithMostPs);
        return elementWithMostPs
    }

    /**
     * Set up a mutationobserver to collect unique children from a dynamic list as you scroll
     * Stop with @see SRS.collect.stop(element)
     * @param {Element} element - The element containing the dynamic list
     * @param {Function} keyFunction - (opt) Function to map children to unique keys (defaults to outerHTML)
     * @param {boolean} log - (opt) Whether to log collection to console (default: true)
     * @returns {Map} - A Map collecting the elements by key
     */
    SRS.collect = (element, keyFunction, log=true) => {
        if (!(element instanceof Element)) {
            throw new TypeError("SRS.collect: param 'element' must be of type Element");
        }
        if (keyFunction === undefined) {
            keyFunction = (el) => el.outerHTML;
        } else if (typeof keyFunction !== "function") {
            throw new TypeError("SRS.collect: param 'keyFunction' must be a function");
        }

        const collector = new Map();
        SRS.collect._collectors.push(collector);

        const firstLastKeys = [undefined, undefined];
        const collectItem = (node) => {
            const isElement = node.nodeType === Node.ELEMENT_NODE;
            if (!isElement) { return; }

            const key = keyFunction(node);
            if (key === undefined) {
                console.warn("SRS.collect: keyFunction returned undefined for node:");
                console.warn(node);
                return;
            }
            collector.set(key, node);
            if (firstLastKeys[0] === undefined) {
                firstLastKeys[0] = key;
            }
            firstLastKeys[1] = key;
        };
        const announceCollection = () => {
            if (!log) { return; }
            let [firstKey, lastKey] = firstLastKeys;
            // if keys are longer than 20 chars, replace with longkeynamepart[+length]
            if (firstKey && firstKey.length > 20) {
                firstKey = `${firstKey.slice(0, 15)}[+${firstKey.length-15}]`;
            }
            if (lastKey && lastKey.length > 20) {
                lastKey = `${lastKey.slice(0, 15)}[+${lastKey.length-15}]`;
            }
            let append = `(${firstKey}...${lastKey})`;
            firstLastKeys[0] = undefined;
            firstLastKeys[1] = undefined;

            console.log(`SRS.collect: Collected ${collector.size} items ${append}`);
        };

        // Collect existing children
        element.childNodes.forEach(collectItem);
        announceCollection();
        // Collect future children
        const observer = new MutationObserver((mutations) => {
            const previousSize = collector.size;
            for (const mutation of mutations) {
                if (mutation.type === "childList") {
                    for (const node of mutation.addedNodes) {
                        const isElement = node.nodeType === Node.ELEMENT_NODE;
                        const isDirectChild = node.parentElement === element;
                        if (isElement && isDirectChild) {
                            collectItem(node);
                        }
                    }
                }
            }
            if (collector.size > previousSize) {
                announceCollection();
            }
        });
        observer.observe(element, { childList: true, subtree: true });
        SRS.collect._observers.get(element)?.disconnect();
        SRS.collect._observers.set(element, observer);
        return collector;
    }

    // Internal map of element -> observer for SRS.collect
    SRS.collect._observers = new Map();

    // Internal array of collectors maps for SRS.collect, in order of creation
    SRS.collect._collectors = new Array();

    /**
    * Stop `SRS.collect`ing
    * @param {Element} element - (opt) The element to stop collecting for. 
    *   If omitted, stops all observers
    */
    SRS.collect.stop = (element) => {
        // if `element` is undefined, stop all observers
        if (element === undefined) {
            for (const [elem, observer] of SRS.collect._observers.entries()) {
                observer.disconnect();
                SRS.collect._observers.delete(elem);
            }
            return;
        }
        const observer = SRS.collect._observers.get(element);
        if (observer) {
            observer.disconnect();
            SRS.collect._observers.delete(element);
        }
    }

    /**
     * Open a plain, full-page textarea in a new tab.
     * The tab is about:blank (same origin), so returned textarea can be read from here.
     * @param {string} text - (opt) Initial contents
     * @returns {HTMLTextAreaElement|undefined} - The textarea (read `.value` later),
     *   or undefined if the popup was blocked
     */
    SRS.textarea = (text = "") => {
        const tab = window.open("", "_blank");
        if (!tab) {
            console.warn("SRS.textarea: popup blocked");
            return;
        }
        const doc = tab.document;
        doc.title = "textarea";
        const style = doc.createElement("style");
        style.textContent = `
            :root { color-scheme: light dark; }
            html, body { margin: 0; height: 100%; }
            textarea {
                box-sizing: border-box; width: 100%; height: 100%;
                padding: 1em; border: none; outline: none; resize: none;
                font-family: monospace;
            }
        `;
        doc.head.appendChild(style);
        const textarea = doc.createElement("textarea");
        textarea.id = "textarea";
        textarea.value = text;
        textarea.spellcheck = false;
        doc.body.appendChild(textarea);
        textarea.focus();
        return textarea;
    }

    SRS.range = function* (start, stop, step=1) {
        if (step === 0) throw new RangeError("SRS.range: step cannot be 0");
        if (stop === undefined) {
            stop = start;
            start = 0;
        }
        if (step > 0) {
            for (let i = start; i < stop; i += step) {
                yield i;
            }
        } else {
            for (let i = start; i > stop; i += step) {
                yield i;
            }
        }
    }

    // generic helper functions
    SRS.f = {};

    SRS.f.id = x => x;
    SRS.f.not = f => (...args) => !f(...args);
    SRS.f.by = by => {
        if (typeof by === "function") return by;
        if (["string", "number", "symbol"].includes(typeof by)) return o => o[by];
        throw new TypeError(`Expected a function or property key, got ${typeof by}`);
    };

    // Callback functions for Array.prototype.sort()
    SRS.sorts = {};

    SRS.sorts.asc = (a, b) => a - b;
    SRS.sorts.desc = (a, b) => b - a;

    SRS.sorts.ascBy = (f) => (a, b) => f(a) - f(b);
    SRS.sorts.descBy = (f) => (a, b) => f(b) - f(a);

    SRS.sorts.ascByKey = (key) => (a, b) => a[key] - b[key];
    SRS.sorts.descByKey = (key) => (a, b) => b[key] - a[key];

    // Callback functions for Array.prototype.filter() and Iterator.prototype.filter()
    SRS.filters = {};

    SRS.filters.in = (B) => B.has ? (a) => B.has(a) : (a) => B.includes(a);
    SRS.filters.notIn = (B) => SRS.f.not(SRS.filters.in(B));

    SRS.filters.unique = () => {
        const seen = new Set();
        return x => !seen.has(x) && (seen.add(x), true)
    }
    SRS.filters.uniqueBy = (f) => {
        const seen = new Set();
        return x => {
            const k = f(x); 
            return !seen.has(k) && (seen.add(k), true); 
        };
    }

    SRS.filters.dropRepeats = () => {
        let prev = Symbol();  // fresh symbol: can't equal any input
        return x => x !== prev && ((prev = x), true);
    };
    SRS.filters.dropRepeatsBy = (f) => {
        let prev = Symbol();
        return x => { 
            const k = f(x); 
            return k !== prev && ((prev = k), true);
        };
    };

    SRS.pipe = Symbol('srs.pipe');
    Object.defineProperty(Object.prototype, SRS.pipe, {
        value: function (f, ...args) {
            return f(this, ...args); 
        },
        writable: true, configurable: true,   // enumerable defaults to false
    });

    SRS.warnOnce = (message) => {
        let warned = false;
        return () => {
            if (!warned) {
                console.warn(message);
                warned = true;
            }
        };
    };

    // A bunch of things which modify the prototype of Array and Object (and others)
    SRS.apply = () => {
        // This method has side effects

        ///////////////////////
        //// Array Methods ////
        ///////////////////////

        /**
         * Returns a new Array containing the members of the calling array which are also in B
         * @param {Array} B
         * @returns {Array}
         */
        Array.prototype.in = function (B) {
            return this.filter(SRS.filters.in(B))
        }

        /**
         * Returns a new Array containing the members of the calling array which are not in B
         * @param {Array} B
         * @returns {Array}
         */
        Array.prototype.notIn = function (B) {
            return this.filter(SRS.filters.notIn(B))
        }

        /**
         * Returns an Object that groups the members of the calling array by the result of the callback
         * @param {Function} callback - Callback function which returns the key to group by
         * @returns {Object}
         */
        Array.prototype.groupBy = function (callback) {
            return this.reduce((acc, item) => {
                const key = callback(item)
                if (!acc[key]) {
                    acc[key] = []
                }
                acc[key].push(item)
                return acc
            }, {})
        }

        /**
         * Returns an Map that groups the members of the calling array by the result of the callback
         * @param {Function} callback - Callback function which returns the key to group by
         * @returns {Map}
         */
        Array.prototype.groupByAsMap = function (callback) {
            return this.reduce((acc, item) => {
                const key = callback(item)
                if (!acc.has(key)) {
                    acc.set(key, [])
                }
                acc.get(key).push(item)
                return acc
            }, new Map())
        }

        // Callback must return pair of [key, value]
        Array.prototype.objectFromEntries = function (callback) {
            if (callback === undefined) {
                return Object.fromEntries(this)
            }
            return Object.fromEntries(this.map(callback))
        }

        // As above, but callback returns key; value unchanged
        Array.prototype.keyBy = function (callback) {
            if (typeof callback === "string") {
                const key = callback
                callback = item => item[key]
            } else if (typeof callback !== "function") {
                throw new TypeError("Array.keyBy() requires a callback function or key string")
            }
            return this.objectFromEntries(item => [callback(item), item])
        }

        const arrayHasWarn = SRS.warnOnce("Arrays use Array.includes()")
        // Alias for when I forget which method goes to which collection because JS has no consistency
        Array.prototype.has = function (item) {
            arrayHasWarn()
            return this.includes(item)
        }

        // Return a Set of the unique values in the array
        Array.prototype.asSet = function () {
            return new Set(this)
        }

        // As above, but return an Array
        Array.prototype.unique = function () {
            return [...new Set(this)]
        }

        // Sorting aliases
        Array.prototype.sortAscending = function () { return this.sort(SRS.sorts.asc) }
        Array.prototype.sortDescending = function () { return this.sort(SRS.sorts.desc) }
        Array.prototype.sortAscBy = function (f) { return this.sort(SRS.sorts.ascBy(f)) }
        Array.prototype.sortDescBy = function (f) { return this.sort(SRS.sorts.descBy(f)) }
        Array.prototype.sortAscByKey = function (key) { return this.sort(SRS.sorts.ascByKey(key)) }
        Array.prototype.sortDescByKey = function (key) { return this.sort(SRS.sorts.descByKey(key)) }

        ////////////////////////////
        //// Array-like Methods ////
        ////////////////////////////

        // Convert Array-like objects to Arrays

        // Convert NodeList to Array
        NodeList.prototype.toArray = function () {
            return Array.from(this);
        };

        // Convert HTMLCollection to Array
        HTMLCollection.prototype.toArray = function () {
            return Array.from(this);
        };

        // Get the hrefs of all links in a NodeList or HTMLCollection
        const hrefs = function () {
            return this.toArray().map(a => a?.href);
        }
        NodeList.prototype.hrefs = hrefs;
        HTMLCollection.prototype.hrefs = hrefs;

        /////////////////////////
        //// Object Methods /////
        /////////////////////////
        
        /**
         * Copy Object.keys(), Object.values(), and Object.entries() to prototype 
         * for convenience when playing with data
         * Warnings to remind you to use native methods in actual code
         */
        Object.prototype.keys = function () {
            console.warn("Use Object.keys(*) instead")
            return Object.keys(this);
        };

        Object.prototype.values = function () {
            console.warn("Use Object.values(*) instead")
            return Object.values(this);
        };

        Object.prototype.entries = function () {
            console.warn("Use Object.entries(*) instead")
            return Object.entries(this);
        };

        // Make Object iterable, using Object.entries()
        Object.prototype[Symbol.iterator] = function* () {
            for (let key of Object.keys(this)) {
                yield [key, this[key]];
            }
        };

        // Make Object filterable
        // Callback is ([k, v]) => boolean
        Object.prototype.filter = function (callback) {
            return Object.fromEntries(Object.entries(this).filter(callback));
        };

        // Make Object filterable, using the keys
        // Callback is (k) => boolean
        Object.prototype.filterByKey = function (callback) {
            return Object.fromEntries(Object.entries(this).filter(([k, _v]) => callback(k)));
        };

        // Make Object filterable using the values
        // Callback is (v) => boolean
        Object.prototype.filterByValue = function (callback) {
            return Object.fromEntries(Object.entries(this).filter(([_k, v]) => callback(v)));
        };

        // Callback is ([k, v]) => keyToGroupBy
        Object.prototype.groupBy = function (callback) {
            return Object.entries(this).groupBy(callback);
        };

        // Generic "PipeTo" function
        // Takes a function and applies it to the object
        Object.prototype.pipeTo = function (f, ...args) {
            return f(this, ...args); 
        };

        /////////////////////////
        //// Promise Methods ////
        /////////////////////////

        // Wait a number of milliseconds and then resolve the promise with the original value
        Promise.prototype.wait = function (ms) {
            return this.then(
                value => new Promise(resolve => setTimeout(() => resolve(value), ms))
            );
        };

        // Store the value of the promise in a global variable
        Promise.prototype.store = function (name) {
            return this.then(value => window[name] = value);
        };

        // Log the value of the promise
        Promise.prototype.log = function () {
            return this.then(value => console.log(value) || value);
        };

        // Fetch methods:

        // .text() the response
        Promise.prototype.text = function () {
            return this.then(response => {
                if (!(response instanceof Response)) {
                    throw new TypeError(
                        "Promise.text() requires a Response object" +
                        "(was previous item in chain a fetch?)"
                    );
                }
                return response.text()
            });
        }

        // .json() the response
        Promise.prototype.json = function () {
            return this.then(response => {
                if (!(response instanceof Response)) {
                    throw new TypeError(
                        "Promise.json() requires a Response object" +
                        "(was previous item in chain a fetch?)"
                    );
                }
                return response.json()
            });
        }

        // return a document from the response
        Promise.prototype.asDocument = function () {
            return this.text().then(text => {
                const parser = new DOMParser();
                return parser.parseFromString(text, "text/html");
            });
        }

        ////////////////
        //// Other /////
        ////////////////

        // Custom Iterator for Number Prototype in JS
        // https://stackoverflow.com/questions/51608130/custom-iterator-for-number-prototype-in-js
        Number.prototype[Symbol.iterator] = function* () {
            for (var i = 0; i < this; i++) {
                yield i;
            }
        };

        // Log object in a chain
        Object.prototype.log = function() {
            console.log(this);
            return this;
        }
        
        // Log string in a chain
        String.prototype.log = function() {
            // Need toString() or it logs as a String object
            console.log(this.toString());
            return this;
        }

        // Copy string to clipboard
        String.prototype.copy = function() {
            SRS.copyToClipboard(this)
            return this
        }
    }

    window.srs = SRS;
    window.SRS = SRS;
})();
