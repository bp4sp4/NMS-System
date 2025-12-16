declare module 'driver.js' {
  export interface DriverStep {
    element: string;
    popover: {
      title?: string;
      description?: string;
      side?: 'top' | 'right' | 'bottom' | 'left';
      align?: 'start' | 'center' | 'end';
      onNextClick?: () => void;
    };
  }

  export interface DriverOptions {
    showProgress?: boolean;
    showButtons?: string[];
    allowClose?: boolean;
    overlayOpacity?: number;
    highlightClass?: string;
    popoverClass?: string;
    steps: DriverStep[];
    onDestroyStarted?: () => void;
    onDestroyed?: () => void;
    onNextClick?: (element: HTMLElement, step: DriverStep, context: { driver: Driver }) => void;
  }

  export interface Driver {
    drive(): void;
    destroy(): void;
    moveNext(): void;
    getActiveIndex(): number;
    isLastStep(): boolean;
    hasNextStep(): boolean;
  }

  export function driver(options: DriverOptions): Driver;
}

