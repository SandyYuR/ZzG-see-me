// Extend the existing DOM harness in memory; do not alter shared/theme test infrastructure.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const filename = path.join(__dirname, 'dom-app-harness.cjs');
const harness = new Module(filename, module);
harness.filename = filename;
harness.paths = module.paths;
harness._compile(fs.readFileSync(filename, 'utf8').replace('window.testApi = {',
  'window.testApi = { getWritableRows, validateLayoutTransfer, layoutDocumentForTransfer, renderLayoutObjectControls, openLayoutObjectPasteDialog, pasteLayoutObjectClipboard, renameSelectedLayoutObject, getCandidateFilterMode, setCandidateFilterMode, captureLayoutObject, pasteLayoutObject, renameLayoutObject, addLayoutPurposeTemplate, layoutObjectIndex, resolveLayoutObjectTarget, getRowsDockedRows, getAuxBarMeta, initLayoutTab, renameLayout, syncAddDialogByKind, handlePrimaryAddLayout, layoutPurposeTemplates,'), filename);
module.exports = harness.exports;
