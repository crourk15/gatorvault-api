'use strict';

/**
 * Codemagic Xcode 27.2 refuses any pod still on iOS 14.
 * The App target is already 15.0; Podfile post_install must raise the pods.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');

const PODFILE = path.join(__dirname, '../../client/ios/App/Podfile');

describe('iOS Podfile deployment target (Codemagic Xcode 27)', () => {
  const podfile = fs.readFileSync(PODFILE, 'utf8');

  it('declares platform ios 15.0', () => {
    assert.match(podfile, /platform :ios, '15\.0'/);
  });

  it('raises pod IPHONEOS_DEPLOYMENT_TARGET below 15.0 up to 15.0', () => {
    assert.match(podfile, /post_install do \|installer\|/);
    assert.match(
      podfile,
      /config\.build_settings\['IPHONEOS_DEPLOYMENT_TARGET'\] = '15\.0'/
    );
    assert.match(podfile, /current\.to_f < 15\.0/);
  });
});
