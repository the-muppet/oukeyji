/**
 * Keybinding discovery module for Oukeyji Board.
 * Discovers keybindings from user config and installed extensions.
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

/** Represents a keybinding discovered from user config or extensions. */
export interface DiscoveredKeybinding {
  key: string;
  command: string;
  when?: string;
  source: 'default' | 'user' | 'extension';
  extensionId?: string;
}

/** Represents a command with keybinding from an installed extension. */
export interface ExtensionShortcut {
  extensionId: string;
  extensionName: string;
  command: string;
  keybinding?: string;
  title: string;
}

/**
 * Derives the VS Code user data folder name from the app name.
 * Handles VS Code, Insiders, VSCodium, and other variants.
 */
function getAppDataFolderName(): string {
  const appName = vscode.env.appName;

  if (appName.includes('Insiders')) {
    return 'Code - Insiders';
  }
  if (appName.includes('VSCodium') || appName.includes('Codium')) {
    return 'VSCodium';
  }
  if (appName.includes('Cursor')) {
    return 'Cursor';
  }
  return 'Code';
}

/**
 * Gets the path to user keybindings.json based on platform and VS Code variant.
 * Detects VS Code, Insiders, VSCodium, Cursor automatically.
 */
export function getKeybindingsPath(): string | null {
  const folderName = getAppDataFolderName();

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    if (appData) {
      return path.join(appData, folderName, 'User', 'keybindings.json');
    }
  } else if (process.platform === 'darwin') {
    const home = process.env.HOME;
    if (home) {
      return path.join(home, 'Library', 'Application Support', folderName, 'User', 'keybindings.json');
    }
  } else {
    // Linux and others
    const configHome = process.env.XDG_CONFIG_HOME || path.join(process.env.HOME || '', '.config');
    return path.join(configHome, folderName, 'User', 'keybindings.json');
  }

  return null;
}

/**
 * Reads user-configured keybindings from keybindings.json.
 * Handles JSON with comments (JSONC) format used by VS Code.
 * Automatically detects VS Code variant (stable, Insiders, VSCodium).
 * @returns Array of user-defined keybindings
 */
export async function discoverUserKeybindings(): Promise<DiscoveredKeybinding[]> {
  const results: DiscoveredKeybinding[] = [];

  const configPath = getKeybindingsPath();
  if (!configPath) {
    console.warn('Oukeyji: Could not determine keybindings.json path');
    return results;
  }

  try {
    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, 'utf-8');
      const cleanContent = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      const keybindings = JSON.parse(cleanContent);

      for (const kb of keybindings) {
        if (kb.key && kb.command && !kb.command.startsWith('-')) {
          results.push({
            key: kb.key,
            command: kb.command,
            when: kb.when,
            source: 'user'
          });
        }
      }
    }
  } catch (error) {
    console.error('Oukeyji: Failed to read user keybindings:', error);
  }

  return results;
}

/**
 * Gets all extension commands that have keybindings defined.
 * Optionally filters to only user-specified extensions via config.
 * @param includeOnly - Optional list of extension IDs to include (empty = all)
 * @returns Array of extension shortcuts with keybindings
 */
export function getExtensionShortcutsWithKeybindings(includeOnly?: string[]): ExtensionShortcut[] {
  const results: ExtensionShortcut[] = [];

  for (const ext of vscode.extensions.all) {
    if (ext.packageJSON.isBuiltin) continue;

    if (includeOnly && includeOnly.length > 0) {
      if (!includeOnly.includes(ext.id)) continue;
    }

    const pkg = ext.packageJSON;
    const contributes = pkg.contributes;
    if (!contributes) continue;

    const commands: Array<{ command: string; title: string }> = contributes.commands || [];
    const keybindings: Array<{ command: string; key: string; when?: string }> =
      contributes.keybindings || [];

    if (keybindings.length === 0) continue;

    const keybindingMap = new Map<string, string>();
    for (const kb of keybindings) {
      if (kb.command && kb.key) {
        keybindingMap.set(kb.command, kb.key);
      }
    }

    for (const cmd of commands) {
      const key = keybindingMap.get(cmd.command);
      if (key) {
        results.push({
          extensionId: ext.id,
          extensionName: pkg.displayName || pkg.name,
          command: cmd.command,
          keybinding: key,
          title: cmd.title
        });
      }
    }
  }

  return results;
}

/**
 * Reads the oukeyji.includeExtensions config setting.
 * @returns Array of extension IDs to include (empty = include all)
 */
export function getIncludedExtensions(): string[] {
  const config = vscode.workspace.getConfiguration('oukeyji');
  return config.get<string[]>('includeExtensions', []);
}
