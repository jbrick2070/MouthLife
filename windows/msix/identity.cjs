// MSIX identity for the MouthLife Windows host: profile validation, the Windows package family
// algorithm, and AppxManifest rendering. Uses Node built-ins only so it runs on any build host.
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const configPath = path.join(__dirname, 'store-identity.json');
const PLACEHOLDER_MARK = 'REPLACE_WITH_';
const PLACEHOLDERS = [
  'IDENTITY_NAME', 'PUBLISHER', 'VERSION', 'ARCHITECTURE', 'DISPLAY_NAME', 'PUBLISHER_DISPLAY_NAME',
  'DESCRIPTION', 'MIN_VERSION', 'MAX_VERSION_TESTED', 'LANGUAGE', 'APPLICATION_ID', 'EXECUTABLE',
  'CAPABILITIES', 'AUMID',
];
const profileFields = ['name', 'publisher', 'publisherDisplayName', 'displayName', 'version', 'packageFamilyName'];

// Restricted and general capabilities this host may declare. Anything else needs review first.
const capabilityElements = {
  runFullTrust: 'rescap:Capability',
};

// Windows' Crockford-style alphabet for the 13-character publisher ID.
const publisherAlphabet = '0123456789abcdefghjkmnpqrstvwxyz';

// The AppxManifest ST_Publisher pattern: RDNs joined by ", ".
const rdnKey = '(?:CN|L|O|OU|E|C|S|STREET|T|G|I|SN|DC|SERIALNUMBER|Description|PostalCode|POBox|Phone|' +
  'X21Address|dnQualifier|OID\\.(?:0|[1-9][0-9]*)(?:\\.(?:0|[1-9][0-9]*))+)';
const rdn = `${rdnKey}=(?:[^,+="<>#;]+|"[^"]*")`;
const publisherPattern = new RegExp(`^${rdn}(?:, ${rdn})*$`);

function publisherId(publisher) {
  const digest = createHash('sha256').update(Buffer.from(publisher, 'utf16le')).digest();
  // The first 64 bits, padded with one zero bit to 65 bits, encoded five bits at a time.
  let bits = digest.readBigUInt64BE(0) << 1n;
  let id = '';
  for (let index = 12; index >= 0; index--) id += publisherAlphabet[Number((bits >> BigInt(index * 5)) & 31n)];
  return id;
}

function packageFamilyName(name, publisher) {
  return `${name}_${publisherId(publisher)}`;
}

function loadIdentityConfig(file = configPath) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function placeholderFields(profile) {
  return profileFields.filter((field) => typeof profile[field] === 'string' && profile[field].includes(PLACEHOLDER_MARK));
}

function requireText(label, value, max) {
  if (typeof value !== 'string' || !value || value !== value.trim() || value.length > max ||
      /[\x00-\x1f\x7f]/.test(value)) {
    throw new Error(`MSIX ${label} must be 1-${max} characters without surrounding spaces or control characters.`);
  }
  return value;
}

function requireVersion(value, store) {
  const parts = typeof value === 'string' ? value.split('.') : [];
  if (parts.length !== 4 || parts.some((part) => !/^(?:0|[1-9][0-9]{0,4})$/.test(part) || Number(part) > 65535)) {
    throw new Error('MSIX version must be four dot-separated numbers from 0 to 65535.');
  }
  if (store && parts[3] !== '0') throw new Error('Microsoft Store packages need revision 0 in the version.');
  return value;
}

function resolveProfile(config, profileName, { version } = {}) {
  const source = config?.profiles?.[profileName];
  if (!source || !Object.hasOwn(config.profiles, profileName)) {
    throw new Error(`Unknown MSIX profile "${profileName}".`);
  }
  const shared = config.shared ?? {};
  const store = profileName === 'store';
  const pending = placeholderFields(source);
  if (pending.length) {
    throw new Error(`MSIX profile "${profileName}" still has placeholder values: ${pending.join(', ')}. ` +
      'Copy them from Partner Center > Product identity.');
  }

  const name = source.name;
  if (typeof name !== 'string' || !/^[A-Za-z0-9.-]{3,50}$/.test(name)) {
    throw new Error('MSIX identity name must be 3-50 letters, digits, dots or hyphens.');
  }
  const publisher = source.publisher;
  if (typeof publisher !== 'string' || publisher.length > 8192 || !publisher.startsWith('CN=') ||
      !publisherPattern.test(publisher)) {
    throw new Error('MSIX publisher must be a certificate subject such as "CN=..." with ", " between parts.');
  }
  const applicationId = shared.applicationId;
  if (typeof applicationId !== 'string' || applicationId.length > 64 ||
      !/^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*$/.test(applicationId)) {
    throw new Error('MSIX applicationId must start with a letter and use letters, digits and single dots.');
  }
  const executable = shared.executable;
  if (typeof executable !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/.test(executable) ||
      /[. ]$/.test(executable)) {
    throw new Error('MSIX executable must be a plain file name without a path or extension.');
  }
  const capabilities = shared.capabilities;
  if (!Array.isArray(capabilities) || !capabilities.includes('runFullTrust') ||
      capabilities.some((capability) => !Object.hasOwn(capabilityElements, capability)) ||
      new Set(capabilities).size !== capabilities.length) {
    throw new Error(`MSIX capabilities must include runFullTrust and only: ${Object.keys(capabilityElements).join(', ')}.`);
  }
  const resolvedVersion = requireVersion(version ?? source.version, store);
  const family = packageFamilyName(name, publisher);
  if (source.packageFamilyName !== family) {
    throw new Error(`MSIX profile "${profileName}" package family ${family} differs from the recorded ` +
      `${source.packageFamilyName}. Recheck the name and publisher.`);
  }
  for (const [label, value] of [['architecture', shared.processorArchitecture], ['language', shared.language]]) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9-]{2,16}$/.test(value)) throw new Error(`MSIX ${label} is invalid.`);
  }
  requireVersion(shared.minWindowsVersion, false);
  requireVersion(shared.maxVersionTested, false);
  const displayName = requireText('displayName', source.displayName, 256);
  // The live product's Store ID (Partner Center > Product identity). Only the Store profile has one:
  // it turns on main.cjs's note that a newer version is in the Microsoft Store. A scratch package
  // must never point a player at the real Store product.
  const storeProductId = source.storeProductId;
  if (storeProductId !== undefined &&
      (!store || typeof storeProductId !== 'string' || !/^[0-9A-Z]{12}$/.test(storeProductId))) {
    throw new Error('MSIX storeProductId must be the 12-character Store ID, and only the store profile may have one.');
  }
  return {
    profile: profileName,
    store,
    name,
    publisher,
    publisherDisplayName: requireText('publisherDisplayName', source.publisherDisplayName, 256),
    displayName,
    description: requireText('description', shared.description, 2048),
    version: resolvedVersion,
    architecture: shared.processorArchitecture,
    language: shared.language,
    minWindowsVersion: shared.minWindowsVersion,
    maxVersionTested: shared.maxVersionTested,
    applicationId,
    executable,
    capabilities: [...capabilities],
    packageFamilyName: family,
    aumid: `${family}!${applicationId}`,
    storeProductId: storeProductId ?? null,
    // Injected into the packaged package.json. main.cjs checks the live family against this value,
    // and asks about Store updates only when the Store ID is there.
    extraMetadata: {
      productName: displayName,
      version: resolvedVersion.split('.').slice(0, 3).join('.'),
      msixPackageFamilyName: family,
      ...(storeProductId === undefined ? {} : { msixStoreProductId: storeProductId }),
    },
  };
}

function assertProfilesDistinct(config) {
  const profiles = Object.keys(config.profiles).map((profileName) => {
    const source = config.profiles[profileName];
    return {
      profileName,
      name: source.name,
      publisher: source.publisher,
      displayName: source.displayName,
      packageFamilyName: placeholderFields(source).length ? null : packageFamilyName(source.name, source.publisher),
    };
  });
  for (let first = 0; first < profiles.length; first++) {
    for (let second = first + 1; second < profiles.length; second++) {
      for (const key of ['name', 'publisher', 'displayName', 'packageFamilyName']) {
        const a = profiles[first][key];
        const b = profiles[second][key];
        if (typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()) {
          throw new Error(`MSIX profiles "${profiles[first].profileName}" and "${profiles[second].profileName}" ` +
            `share the same ${key}.`);
        }
      }
    }
  }
}

function escapeXml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function renderManifest(template, profile) {
  const values = {
    IDENTITY_NAME: profile.name,
    PUBLISHER: profile.publisher,
    VERSION: profile.version,
    ARCHITECTURE: profile.architecture,
    DISPLAY_NAME: profile.displayName,
    PUBLISHER_DISPLAY_NAME: profile.publisherDisplayName,
    DESCRIPTION: profile.description,
    MIN_VERSION: profile.minWindowsVersion,
    MAX_VERSION_TESTED: profile.maxVersionTested,
    LANGUAGE: profile.language,
    APPLICATION_ID: profile.applicationId,
    EXECUTABLE: `${profile.executable}.exe`,
    AUMID: profile.aumid,
  };
  const rendered = template.replace(/\{\{([A-Z_]+)\}\}/g, (match, key) => {
    if (key === 'CAPABILITIES') {
      return profile.capabilities.map((capability) =>
        `<${capabilityElements[capability]} Name="${escapeXml(capability)}" />`).join('\n    ');
    }
    if (!Object.hasOwn(values, key)) throw new Error(`Unknown AppxManifest placeholder ${key}.`);
    if (key === 'AUMID' && values.AUMID.includes('--')) throw new Error('The AUMID cannot appear in an XML comment.');
    return escapeXml(values[key]);
  });
  if (/\{\{|\}\}|REPLACE_WITH_/.test(rendered)) throw new Error('The AppxManifest still has unfilled placeholders.');
  parseXml(rendered);
  return rendered;
}

// A strict XML 1.0 well-formedness check for the manifest subset: elements, attributes, comments,
// the XML declaration and the five predefined or numeric character references. No DTDs or CDATA.
function parseXml(text) {
  let index = 0;
  const name = /[A-Za-z_][A-Za-z0-9_.:-]*/y;
  const fail = (message) => { throw new Error(`Malformed XML at offset ${index}: ${message}`); };
  const decode = (raw) => {
    if (/[<]/.test(raw)) fail('unescaped <');
    return raw.replace(/&([^;]*);?/g, (match, ref) => {
      if (!match.endsWith(';')) fail('unterminated entity');
      const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[ref];
      if (named) return named;
      const numeric = /^#(?:x([0-9A-Fa-f]{1,6})|([0-9]{1,7}))$/.exec(ref);
      if (!numeric) fail(`unknown entity &${ref};`);
      const code = numeric[1] ? parseInt(numeric[1], 16) : Number(numeric[2]);
      if (code > 0x10ffff || (code < 0x20 && ![9, 10, 13].includes(code))) fail('invalid character reference');
      return String.fromCodePoint(code);
    });
  };
  const readName = () => {
    name.lastIndex = index;
    const match = name.exec(text);
    if (!match) fail('expected a name');
    index += match[0].length;
    return match[0];
  };
  const skipSpace = () => { while (/\s/.test(text[index] ?? '')) index++; };
  const skipMisc = () => {
    for (;;) {
      skipSpace();
      if (text.startsWith('<!--', index)) {
        const end = text.indexOf('-->', index + 4);
        if (end < 0) fail('unterminated comment');
        if (text.slice(index + 4, end).includes('--') || text[end - 1] === '-') fail('"--" inside a comment');
        index = end + 3;
      } else {
        return;
      }
    }
  };

  if (text.charCodeAt(0) === 0xfeff) index = 1;
  if (text.startsWith('<?xml', index)) {
    const end = text.indexOf('?>', index);
    if (end < 0 || !/^<\?xml\s+version="1\.0"(?:\s+encoding="utf-8")?\s*$/i.test(text.slice(index, end))) {
      fail('invalid XML declaration');
    }
    index = end + 2;
  }
  skipMisc();
  if (text[index] !== '<') fail('expected the root element');

  const parseElement = () => {
    index++;
    const node = { name: readName(), attributes: {}, children: [], text: '' };
    for (;;) {
      const hadSpace = /\s/.test(text[index] ?? '');
      skipSpace();
      if (text.startsWith('/>', index)) { index += 2; return node; }
      if (text[index] === '>') { index++; break; }
      if (!hadSpace) fail('expected whitespace before an attribute');
      const attribute = readName();
      skipSpace();
      if (text[index] !== '=') fail('expected = after an attribute name');
      index++;
      skipSpace();
      const quote = text[index];
      if (quote !== '"' && quote !== "'") fail('attribute values must be quoted');
      const end = text.indexOf(quote, index + 1);
      if (end < 0) fail('unterminated attribute value');
      if (Object.hasOwn(node.attributes, attribute)) fail(`duplicate attribute ${attribute}`);
      node.attributes[attribute] = decode(text.slice(index + 1, end));
      index = end + 1;
    }
    for (;;) {
      const next = text.indexOf('<', index);
      if (next < 0) fail(`unclosed element ${node.name}`);
      node.text += decode(text.slice(index, next));
      index = next;
      if (text.startsWith('</', index)) {
        index += 2;
        if (readName() !== node.name) fail(`mismatched closing tag for ${node.name}`);
        skipSpace();
        if (text[index] !== '>') fail('expected >');
        index++;
        node.text = node.text.trim();
        return node;
      }
      if (text.startsWith('<!--', index)) { skipMisc(); continue; }
      if (text.startsWith('<!', index) || text.startsWith('<?', index)) fail('unsupported markup');
      node.children.push(parseElement());
    }
  };

  const root = parseElement();
  skipMisc();
  if (index !== text.length) fail('content after the root element');
  return root;
}

module.exports = {
  PLACEHOLDER_MARK,
  PLACEHOLDERS,
  assertProfilesDistinct,
  loadIdentityConfig,
  packageFamilyName,
  parseXml,
  placeholderFields,
  publisherId,
  renderManifest,
  resolveProfile,
};
