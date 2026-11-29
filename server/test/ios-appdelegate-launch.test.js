'use strict';

/**
 * TestFlight 1.0.34 died on install after Codemagic switched latest to Xcode 27.2.
 * Keep the 1.0.33 AppDelegate launch path (no WKWebsiteDataStore) until UIScene.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');

const ROOT = path.join(__dirname, '../..');
const APP_DELEGATE = path.join(ROOT, 'client/ios/App/App/AppDelegate.swift');
const CODEMAGIC = path.join(ROOT, 'codemagic.yaml');

describe('iOS AppDelegate launch (1.0.33 path)', () => {
  const src = fs.readFileSync(APP_DELEGATE, 'utf8');

  it('does not import WebKit or wipe WKWebsiteDataStore', () => {
    assert.doesNotMatch(src, /import WebKit/);
    assert.doesNotMatch(src, /WKWebsiteDataStore/);
    assert.doesNotMatch(src, /removeAllCachedResponses/);
  });

  it('still initializes Meta App Events on launch', () => {
    assert.match(src, /import FBSDKCoreKit/);
    assert.match(src, /ApplicationDelegate\.shared\.application/);
    assert.match(src, /AppEvents\.shared\.activateApp/);
  });
});

describe('Codemagic Xcode pin (not 27.2 latest)', () => {
  const yaml = fs.readFileSync(CODEMAGIC, 'utf8');

  it('pins Xcode 26.2 so iOS 27 SDK cannot kill AppDelegate-only apps', () => {
    assert.match(yaml, /xcode: 26\.2/);
    assert.doesNotMatch(yaml, /xcode: latest/);
  });
});
