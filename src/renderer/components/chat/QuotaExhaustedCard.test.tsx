// @vitest-environment jsdom

import { MantineProvider } from '@mantine/core'
import { describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@/test-utils'
import { QuotaExhaustedCard } from './QuotaExhaustedCard'

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn(
    (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })
  ),
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

describe('QuotaExhaustedCard', () => {
  test('renders a status card with a local settings action and no purchase CTA', () => {
    const onAction = vi.fn()
    render(
      <MantineProvider>
        <QuotaExhaustedCard kind="quota-exhausted" action="upgrade-plan" onAction={onAction} />
      </MantineProvider>
    )

    expect(screen.getByRole('status')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()

    // The hosted service this state came from is not part of this build, so the
    // card offers local settings instead of a plan purchase.
    expect(screen.getByText('Chatbox AI service is unavailable')).toBeTruthy()
    expect(
      screen.getByText(
        'This message came from the hosted Chatbox AI service, which this build does not include. Nothing was billed for it here.'
      )
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Buy expansion pack' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open Model Provider Settings' }))
    expect(onAction).toHaveBeenCalledOnce()
  })

  test('says the same thing regardless of which legacy quota action was recorded', () => {
    render(
      <MantineProvider>
        <QuotaExhaustedCard kind="quota-exhausted" action="buy-expansion-pack" onAction={vi.fn()} />
      </MantineProvider>
    )

    expect(
      screen.getByText(
        'This message came from the hosted Chatbox AI service, which this build does not include. Nothing was billed for it here.'
      )
    ).toBeTruthy()
  })

  test('reports the free quota state without promising a daily reset', () => {
    render(
      <MantineProvider>
        <QuotaExhaustedCard kind="free-quota-exhausted" action="upgrade-plan" onAction={vi.fn()} />
      </MantineProvider>
    )

    expect(screen.queryByText(/Free points reset daily/)).toBeNull()
    expect(screen.getByText('Chatbox AI service is unavailable')).toBeTruthy()
  })

  test('explains the OCR case and opens OCR model settings', () => {
    const onConfigureOcr = vi.fn()
    render(
      <MantineProvider>
        <QuotaExhaustedCard
          kind="ocr-quota-exhausted"
          action="upgrade-plan"
          onAction={vi.fn()}
          onConfigureOcr={onConfigureOcr}
        />
      </MantineProvider>
    )

    expect(screen.getByText('Chatbox AI OCR is unavailable')).toBeTruthy()
    expect(screen.getByText(/Choose another OCR model in settings/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'OCR model settings' }))
    expect(onConfigureOcr).toHaveBeenCalledOnce()
  })

  test('uses the same OCR copy for the free OCR variant', () => {
    render(
      <MantineProvider>
        <QuotaExhaustedCard
          kind="free-ocr-quota-exhausted"
          action="upgrade-plan"
          onAction={vi.fn()}
          onConfigureOcr={vi.fn()}
        />
      </MantineProvider>
    )

    expect(screen.getByText('Chatbox AI OCR is unavailable')).toBeTruthy()
    expect(screen.queryByText(/Free points reset daily/)).toBeNull()
  })
})
