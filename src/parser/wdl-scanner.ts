// WDL Scanner (Tokenizer)

export enum TokenType {
  // Keywords
  VERSION = 'VERSION',
  IMPORT = 'IMPORT',
  AS = 'AS',
  WORKFLOW = 'WORKFLOW',
  TASK = 'TASK',
  CALL = 'CALL',
  SCATTER = 'SCATTER',
  IF = 'IF',
  ELSE = 'ELSE',
  INPUT = 'INPUT',
  OUTPUT = 'OUTPUT',
  META = 'META',
  PARAMETER_META = 'PARAMETER_META',
  RUNTIME = 'RUNTIME',
  COMMAND = 'COMMAND',
  STRUCT = 'STRUCT',
  
  // Literals
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  BOOLEAN = 'BOOLEAN',
  NULL = 'NULL',
  IDENTIFIER = 'IDENTIFIER',
  
  // Operators
  EQUALS = 'EQUALS',
  PLUS = 'PLUS',
  MINUS = 'MINUS',
  STAR = 'STAR',
  SLASH = 'SLASH',
  PERCENT = 'PERCENT',
  EQ = 'EQ',
  NEQ = 'NEQ',
  LT = 'LT',
  LTE = 'LTE',
  GT = 'GT',
  GTE = 'GTE',
  AND = 'AND',
  OR = 'OR',
  NOT = 'NOT',
  
  // Delimiters
  LPAREN = 'LPAREN',
  RPAREN = 'RPAREN',
  LBRACE = 'LBRACE',
  RBRACE = 'RBRACE',
  LBRACKET = 'LBRACKET',
  RBRACKET = 'RBRACKET',
  LANGLE = 'LANGLE',
  RANGLE = 'RANGLE',
  COMMA = 'COMMA',
  DOT = 'DOT',
  COLON = 'COLON',
  
  // Special
  ARROW = 'ARROW',
  PLACEHOLDER_START = 'PLACEHOLDER_START',
  PLACEHOLDER_END = 'PLACEHOLDER_END',
  
  // Control
  EOF = 'EOF',
  NEWLINE = 'NEWLINE',
  WHITESPACE = 'WHITESPACE',
  COMMENT = 'COMMENT',
  COMMAND_BLOCK = 'COMMAND_BLOCK'
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
}

const KEYWORDS: Record<string, TokenType> = {
  'version': TokenType.VERSION,
  'import': TokenType.IMPORT,
  'as': TokenType.AS,
  'workflow': TokenType.WORKFLOW,
  'task': TokenType.TASK,
  'call': TokenType.CALL,
  'scatter': TokenType.SCATTER,
  'if': TokenType.IF,
  'else': TokenType.ELSE,
  'input': TokenType.INPUT,
  'output': TokenType.OUTPUT,
  'meta': TokenType.META,
  'parameter_meta': TokenType.PARAMETER_META,
  'runtime': TokenType.RUNTIME,
  'command': TokenType.COMMAND,
  'struct': TokenType.STRUCT,
  'true': TokenType.BOOLEAN,
  'false': TokenType.BOOLEAN,
  'null': TokenType.NULL
};

export class WdlScanner {
  private source: string;
  private tokens: Token[] = [];
  private start: number = 0;
  private current: number = 0;
  private line: number = 1;
  private column: number = 1;
  private inCommand: boolean = false;

  constructor(source: string) {
    this.source = source;
  }

  scanTokens(): Token[] {
    while (!this.isAtEnd()) {
      this.start = this.current;
      this.scanToken();
    }
    this.tokens.push(this.makeToken(TokenType.EOF));
    return this.tokens;
  }

  private scanToken(): void {
    const c = this.advance();

    if (this.inCommand) {
      this.scanCommandToken(c);
      return;
    }

    switch (c) {
      case ' ':
      case '\r':
      case '\t':
        this.column++;
        break;
      case '\n':
        this.tokens.push(this.makeToken(TokenType.NEWLINE));
        this.line++;
        this.column = 1;
        break;
      case '{':
        this.tokens.push(this.makeToken(TokenType.LBRACE));
        this.column++;
        break;
      case '}':
        this.tokens.push(this.makeToken(TokenType.RBRACE));
        this.column++;
        break;
      case '(':
        this.tokens.push(this.makeToken(TokenType.LPAREN));
        this.column++;
        break;
      case ')':
        this.tokens.push(this.makeToken(TokenType.RPAREN));
        this.column++;
        break;
      case '[':
        this.tokens.push(this.makeToken(TokenType.LBRACKET));
        this.column++;
        break;
      case ']':
        this.tokens.push(this.makeToken(TokenType.RBRACKET));
        this.column++;
        break;
      case '<':
        if (this.peek() === '<') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.PLACEHOLDER_START));
        } else {
          this.tokens.push(this.makeToken(TokenType.LANGLE));
        }
        this.column++;
        break;
      case '>':
        if (this.peek() === '>') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.PLACEHOLDER_END));
        } else {
          this.tokens.push(this.makeToken(TokenType.RANGLE));
        }
        this.column++;
        break;
      case ',':
        this.tokens.push(this.makeToken(TokenType.COMMA));
        this.column++;
        break;
      case '.':
        this.tokens.push(this.makeToken(TokenType.DOT));
        this.column++;
        break;
      case ':':
        this.tokens.push(this.makeToken(TokenType.COLON));
        this.column++;
        break;
      case '=':
        if (this.peek() === '=') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.EQ));
        } else if (this.peek() === '>') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.ARROW));
        } else {
          this.tokens.push(this.makeToken(TokenType.EQUALS));
        }
        this.column++;
        break;
      case '+':
        this.tokens.push(this.makeToken(TokenType.PLUS));
        this.column++;
        break;
      case '-':
        this.tokens.push(this.makeToken(TokenType.MINUS));
        this.column++;
        break;
      case '*':
        this.tokens.push(this.makeToken(TokenType.STAR));
        this.column++;
        break;
      case '/':
        this.tokens.push(this.makeToken(TokenType.SLASH));
        this.column++;
        break;
      case '%':
        this.tokens.push(this.makeToken(TokenType.PERCENT));
        this.column++;
        break;
      case '!':
        if (this.peek() === '=') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.NEQ));
          this.column += 2;
        }
        break;
      case '<':
        if (this.peek() === '=') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.LTE));
          this.column += 2;
        } else {
          this.tokens.push(this.makeToken(TokenType.LT));
          this.column++;
        }
        break;
      case '>':
        if (this.peek() === '=') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.GTE));
          this.column += 2;
        } else {
          this.tokens.push(this.makeToken(TokenType.GT));
          this.column++;
        }
        break;
      case '&':
        if (this.peek() === '&') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.AND));
          this.column += 2;
        }
        break;
      case '|':
        if (this.peek() === '|') {
          this.advance();
          this.tokens.push(this.makeToken(TokenType.OR));
          this.column += 2;
        }
        break;
      case '"':
        this.string();
        break;
      case '\'':
        this.string();
        break;
      case '#':
        this.comment();
        break;
      default:
        if (this.isDigit(c)) {
          this.number();
        } else if (this.isAlpha(c)) {
          this.identifier();
        } else {
          this.column++;
        }
        break;
    }
  }

  private scanCommandToken(c: string): void {
    if (c === '}') {
      this.inCommand = false;
      this.tokens.push(this.makeToken(TokenType.RBRACE));
      this.column++;
    } else if (c === '\n') {
      this.tokens.push(this.makeToken(TokenType.NEWLINE));
      this.line++;
      this.column = 1;
    } else if (c === '~') {
      // Placeholder within command block
      this.column++;
      const placeholder = this.readUntil('}');
      this.tokens.push({
        type: TokenType.STRING,
        value: '~' + placeholder + '}',
        line: this.line,
        column: this.column
      });
    } else {
      // Collect command block content
      const content = this.readUntil('\n}');
      if (content.trim().length > 0 || content.includes('\n')) {
        this.tokens.push({
          type: TokenType.COMMAND_BLOCK,
          value: c + content,
          line: this.line,
          column: this.column
        });
        this.column += content.length + 1;
      }
    }
  }

  private string(): void {
    const quote = this.source[this.current - 1];
    while (this.peek() !== quote && !this.isAtEnd()) {
      if (this.peek() === '\n') {
        this.line++;
        this.column = 1;
      }
      if (this.peek() === '\\') {
        this.advance();
      }
      this.advance();
    }

    if (this.isAtEnd()) {
      throw new Error(`Unterminated string at line ${this.line}`);
    }

    this.advance(); // closing quote

    const value = this.source.slice(this.start + 1, this.current - 1);
    this.tokens.push(this.makeToken(TokenType.STRING));
    this.column += value.length + 2;
  }

  private number(): void {
    while (this.isDigit(this.peek())) {
      this.advance();
    }

    if (this.peek() === '.' && this.isDigit(this.peekNext())) {
      this.advance();
      while (this.isDigit(this.peek())) {
        this.advance();
      }
    }

    this.tokens.push(this.makeToken(TokenType.NUMBER));
    this.column += this.current - this.start;
  }

  private identifier(): void {
    while (this.isAlphaNumeric(this.peek())) {
      this.advance();
    }

    const text = this.source.slice(this.start, this.current);
    let type = KEYWORDS[text.toLowerCase()];
    if (!type) {
      type = TokenType.IDENTIFIER;
    }
    
    this.tokens.push(this.makeToken(type));
    this.column += this.current - this.start;

    // Check if entering command block
    if (type === TokenType.COMMAND && this.peek() === '{') {
      this.inCommand = true;
    }
  }

  private comment(): void {
    while (this.peek() !== '\n' && !this.isAtEnd()) {
      this.advance();
    }
    // Skip the comment, don't add to tokens
  }

  private readUntil(stopChars: string): string {
    const start = this.current;
    while (!stopChars.includes(this.peek()) && !this.isAtEnd()) {
      if (this.peek() === '\n') {
        this.line++;
        this.column = 1;
      }
      this.advance();
    }
    return this.source.slice(start, this.current);
  }

  private advance(): string {
    this.current++;
    return this.source[this.current - 1];
  }

  private peek(): string {
    if (this.isAtEnd()) return '\0';
    return this.source[this.current];
  }

  private peekNext(): string {
    if (this.current + 1 >= this.source.length) return '\0';
    return this.source[this.current + 1];
  }

  private isAtEnd(): boolean {
    return this.current >= this.source.length;
  }

  private isDigit(c: string): boolean {
    return c >= '0' && c <= '9';
  }

  private isAlpha(c: string): boolean {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
  }

  private isAlphaNumeric(c: string): boolean {
    return this.isAlpha(c) || this.isDigit(c);
  }

  private makeToken(type: TokenType): Token {
    return {
      type,
      value: this.source.slice(this.start, this.current),
      line: this.line,
      column: this.column - (this.current - this.start)
    };
  }
}

export function scanWdl(source: string): Token[] {
  const scanner = new WdlScanner(source);
  return scanner.scanTokens();
}