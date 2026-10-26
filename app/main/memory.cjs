const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

class MemoryManager {
  constructor(root, filename = 'memories.json') {
    this.root = root;
    this.file = path.join(root, filename);
    this.memories = this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = fs.readFileSync(this.file, 'utf8');
        const data = JSON.parse(raw);
        if (Array.isArray(data)) return data;
      }
    } catch {}
    return [];
  }

  save() {
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.memories, null, 2), 'utf8');
    } catch {}
  }

  list() {
    return [...this.memories];
  }

  add(text) {
    if (typeof text !== 'string') return null;
    const clean = text.replace(/^[-*•\s]+/, '').trim().slice(0, 400);
    if (!clean) return null;
    const exists = this.memories.find(m => m.text.toLowerCase() === clean.toLowerCase());
    if (exists) return exists;
    const item = {
      id: crypto.randomUUID().slice(0, 8),
      text: clean,
      createdAt: new Date().toISOString()
    };
    this.memories.unshift(item);
    if (this.memories.length > 50) this.memories = this.memories.slice(0, 50);
    this.save();
    return item;
  }

  remove(id) {
    const prev = this.memories.length;
    this.memories = this.memories.filter(m => m.id !== id);
    if (this.memories.length !== prev) {
      this.save();
      return true;
    }
    return false;
  }

  update(id,text) {
    if(typeof text!=='string'||!text.trim())throw new Error('Write a memory first.');
    const item=this.memories.find(memory=>memory.id===id);
    if(!item)throw new Error('That memory is no longer saved.');
    const clean=text.replace(/^[-*•\s]+/,'').trim().slice(0,400);
    if(!clean)throw new Error('Write a memory first.');
    item.text=clean;
    this.save();return item;
  }

  forget(query) {
    if (typeof query !== 'string' || !query.trim()) return false;
    const q = query.trim().toLowerCase();
    const prev = this.memories.length;
    this.memories = this.memories.filter(m => {
      const t = m.text.toLowerCase();
      return m.id !== q && !t.includes(q) && !q.includes(t);
    });
    if (this.memories.length !== prev) {
      this.save();
      return true;
    }
    return false;
  }

  clear() {
    this.memories = [];
    this.save();
  }

  formatForPrompt() {
    if (!this.memories.length) return '';
    const lines = this.memories.slice(0, 15).map(m => `- ${m.text}`).join('\n');
    return `Personal details the user explicitly shared (use naturally when relevant; do not infer additional personal facts from the screen or filenames):\n${lines}`;
  }
}

module.exports = { MemoryManager };
