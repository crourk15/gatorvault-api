'use strict';

/**
 * TestFlight 1.0.34 crashed on install: WKWebsiteDataStore.removeData in
 * didFinishLaunching races WebKit's first content process.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');

const APP_DELEGATE = path.join(
  __dirname,
  '../../client/ios/App/App/AppDelegate.swift'
);

describe('iOS AppDelegate launch (no WK wipe on install)', () => {
  const src = fs.readFileSync(APP_DELEGATE, 'utf8');
  const launchStart = src.indexOf('didFinishLaunchingWithOptions');
  const launchEnd = src.indexOf('func applicationWillResignActive');
  assert.ok(launchStart >= 0 && launchEnd > launchStart);
  const launch = src.slice(launchStart, launchEnd);

  it('does not call WKWebsiteDataStore.removeData during didFinishLaunching', () => {
    assert.doesNotMatch(launch, /WKWebsiteDataStore\.default\(\)/);
    assert.doesNotMatch(launch, /\.removeData\(/);
  });

  it('still clears URLCache on launch without touching local storage', () => {
    assert.match(launch, /URLCache\.shared\.removeAllCachedResponses/);
    assert.doesNotMatch(src, /WKWebsiteDataTypeLocalStorage/);
    assert.doesNotMatch(src, /WKWebsiteDataTypeCookies/);
  });

  it('defers WK HTTP cache bust until after first paint', () => {
    assert.match(src, /bustStaleWebCacheAfterFirstPaint/);
    assert.match(src, /asyncAfter\(deadline: \.now\(\) \+ 3\.0\)/);
    assert.match(src, /WKWebsiteDataTypeDiskCache/);
    assert.match(src, /WKWebsiteDataTypeMemoryCache/);
  });
});
