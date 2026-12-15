'use strict';
// Run after updating the bundled menu. No prices, availability, or options here.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const context = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'demo-menu.js'),'utf8'),context);
const rows = context.window.DEMO_MENU.map(({id,name,description,category}) => ({id,name,description,category}));
fs.writeFileSync(path.join(root,'assets/menu-search-v8.json'), JSON.stringify(rows) + '\n');
