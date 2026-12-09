import React from 'react';
import { BusyContent } from './Spinner.jsx';
import { Icon } from './Icon.jsx';
import { iconOnly, link } from './Button.module.css';

const variantClasses = {
  primary: 'add',
  secondary: 'cancel',
  ghost: 'ghost-button',
  danger: 'danger-button',
  text: 'text-button',
  section: 'section-add',
};

function buttonClass(variant, className) {
  return [variantClasses[variant] || variantClasses.primary, className].filter(Boolean).join(' ');
}

/**
 * Shared action primitive; native button semantics and all native props are retained.
 * Use type="submit" explicitly inside forms. Keep styling variants centralized here.
 */
export function Button({
  variant = 'primary',
  type = 'button',
  className,
  children,
  busy = false,
  ...props
}) {
  return (
    <button
      type={type}
      className={buttonClass(variant, className)}
      {...props}
      disabled={busy || props.disabled}
      aria-busy={busy || props['aria-busy']}
    >
      {busy ? <BusyContent busy>{children}</BusyContent> : children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...props }) {
  return (
    <Button
      className={[iconOnly, className].filter(Boolean).join(' ')}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon name={icon} />
    </Button>
  );
}

export function ButtonLink({ variant = 'primary', className, children, ...props }) {
  return (
    <a className={buttonClass(variant, [link, className].filter(Boolean).join(' '))} {...props}>
      {children}
    </a>
  );
}
