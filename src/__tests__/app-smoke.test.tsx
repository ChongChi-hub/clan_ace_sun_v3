import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { AppRoot } from '../App';

describe('AppRoot smoke test', () => {
  it('renders CLAN ACE SUN brand title inside HashRouter', () => {
    render(<AppRoot />);
    expect(screen.getByText(/CLAN ACE SUN/i)).toBeInTheDocument();
  });
});
