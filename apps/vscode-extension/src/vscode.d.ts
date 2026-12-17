// Minimal ambient declarations for the slice of the VS Code API this
// extension uses. The repo has no @types/vscode and this slice must not add
// npm dependencies, so the used surface is declared by hand. When the
// extension is prepared for real publishing, replace this file with the
// official @types/vscode devDependency and delete it.
declare module "vscode" {
  export class Uri {
    readonly scheme: string;
    readonly fsPath: string;
    static file(path: string): Uri;
    static parse(value: string): Uri;
    toString(): string;
  }

  export interface Disposable {
    dispose(): void;
  }

  export interface ExtensionContext {
    subscriptions: Disposable[];
  }

  export interface Position {
    readonly line: number;
    readonly character: number;
  }

  export interface Selection {
    readonly start: Position;
    readonly end: Position;
    readonly isEmpty: boolean;
  }

  export interface TextDocument {
    readonly uri: Uri;
    readonly fileName: string;
    readonly languageId: string;
    getText(selection?: Selection): string;
  }

  export interface TextEditor {
    readonly document: TextDocument;
    readonly selection: Selection;
  }

  export interface OpenDialogOptions {
    canSelectFiles?: boolean;
    canSelectFolders?: boolean;
    canSelectMany?: boolean;
    openLabel?: string;
    title?: string;
  }

  export namespace window {
    const activeTextEditor: TextEditor | undefined;
    function showInformationMessage(message: string): PromiseLike<string | undefined>;
    function showErrorMessage(message: string): PromiseLike<string | undefined>;
    function showOpenDialog(options: OpenDialogOptions): PromiseLike<Uri[] | undefined>;
  }

  export namespace workspace {
    function openTextDocument(options: {
      content: string;
      language?: string;
    }): PromiseLike<TextDocument>;
  }

  export namespace commands {
    function registerCommand(
      command: string,
      callback: (...args: never[]) => unknown,
    ): Disposable;
    function executeCommand<T = unknown>(command: string, ...args: unknown[]): PromiseLike<T>;
  }
}
