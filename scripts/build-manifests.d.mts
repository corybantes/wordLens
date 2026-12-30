export interface GeneratedManifest {
  manifest_version: number;
  name: string;
  version: string;
  permissions: string[];
  host_permissions: string[];
  content_security_policy: {
    extension_pages: string;
  };
  [key: string]: unknown;
}

export function createManifest(target: 'firefox' | 'chrome' | 'edge'): GeneratedManifest;
