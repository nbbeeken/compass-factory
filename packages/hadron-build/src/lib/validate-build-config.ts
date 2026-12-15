const platformRequiredKeys = Object.create({
  darwin: ['dmg_background', 'app_category_type', 'icon'],
  linux: ['deb_section', 'rpm_categories', 'icon'],
  win32: ['icon', 'favicon_url', 'loading_gif', 'background', 'banner'],
});

export function validateBuildConfig(platform: string, config: unknown): void {
  const requiredKeys = platformRequiredKeys[platform];
  if (!requiredKeys) {
    throw new Error(`Unsupported platform: ${platform}`);
  }

  if (typeof config !== 'object' || config === null) {
    throw new Error(`Missing ${platform} config`);
  }

  for (const key of requiredKeys) {
    if (!Reflect.get(config, key)) {
      throw new Error(`Missing \`${key}\` in ${platform} config`);
    }
  }

  // Validate the icons object
  if (!('icon' in config) || typeof config.icon !== 'object') {
    throw new Error(`Invalid \`icon\` in ${platform} config`);
  }
}
