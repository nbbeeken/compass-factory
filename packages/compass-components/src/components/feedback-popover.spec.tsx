import React, { useState } from 'react';
import { expect } from 'chai';
import Sinon from 'sinon';
import {
  render,
  screen,
  cleanup,
  userEvent,
  waitFor,
} from '@mongodb-js/testing-library-compass';

import { FeedbackPopover } from './feedback-popover';

function FeedbackPopoverRenderer(
  props: Partial<React.ComponentProps<typeof FeedbackPopover>>
) {
  const buttonRef = React.createRef<any>();
  const [open, setOpen] = useState(false);

  return (
    <div data-testid="outside-modal-area">
      <button
        data-testid="open-feedback-button"
        ref={buttonRef}
        onClick={() => setOpen(!open)}
      >
        Feedback Button
      </button>
      <FeedbackPopover
        label="test"
        placeholder=""
        refEl={buttonRef}
        open={open}
        setOpen={setOpen}
        onSubmitFeedback={() => {
          /* no-op */
        }}
        {...props}
      />
    </div>
  );
}

const renderFeedbackPopover = (
  props: Partial<React.ComponentProps<typeof FeedbackPopover>>
) => {
  render(<FeedbackPopoverRenderer {...props} />);
};

describe('FeedbackPopover', function () {
  afterEach(cleanup);

  it('renders the popover and passes feedback when submitted', async function () {
    let feedbackText = '';
    renderFeedbackPopover({
      onSubmitFeedback: (text: string) => {
        feedbackText = text;
      },
    });

    expect(screen.queryByRole('textbox')).to.not.exist;

    userEvent.click(screen.getByRole('button', { name: 'Feedback Button' }));

    const textArea = screen.getByTestId('feedback-popover-textarea');
    expect(textArea).to.be.visible;
    userEvent.type(textArea, 'pineapple');

    userEvent.click(screen.getByText('Submit'));
    // Wait for the event to go through.
    await new Promise((resolve) => setTimeout(resolve, 3));

    expect(feedbackText).to.equal('pineapple');
  });

  it('renders the popover and passes feedback with no text when the popover closed without submitting', async function () {
    let feedbackText = '';
    renderFeedbackPopover({
      onSubmitFeedback: (text: string) => {
        feedbackText = text;
      },
    });

    expect(screen.queryByRole('textbox')).to.not.exist;

    const outsideModal = screen.getByTestId('outside-modal-area');
    userEvent.click(outsideModal);

    // Wait for the event to go through.
    await new Promise((resolve) => setTimeout(resolve, 3));

    expect(feedbackText).to.equal('');
  });

  it('renders the popover and passes feedback with no text when user presses esc', async function () {
    let feedbackText = '';
    renderFeedbackPopover({
      onSubmitFeedback: (text: string) => {
        feedbackText = text;
      },
    });

    expect(screen.queryByRole('textbox')).to.not.exist;

    userEvent.keyboard('{Escape}');

    // Wait for the event to go through.
    await new Promise((resolve) => setTimeout(resolve, 3));

    expect(feedbackText).to.equal('');
  });

  it('calls the latest onSubmitFeedback when the popover is closed by clicking outside', async function () {
    const buttonRef = React.createRef<HTMLButtonElement>();
    const initialOnSubmit = Sinon.spy();
    const latestOnSubmit = Sinon.spy();
    const setOpen = Sinon.spy();
    const renderPopover = (onSubmitFeedback: (text: string) => void) => (
      <div data-testid="outside-modal-area">
        <button ref={buttonRef}>Feedback Button</button>
        <FeedbackPopover
          label="test"
          placeholder=""
          refEl={buttonRef}
          open
          setOpen={setOpen}
          onSubmitFeedback={onSubmitFeedback}
        />
      </div>
    );
    const { rerender } = render(renderPopover(initialOnSubmit));
    rerender(renderPopover(latestOnSubmit));
    expect(screen.getByTestId('feedback-popover-textarea')).to.be.visible;

    userEvent.click(screen.getByTestId('outside-modal-area'));

    await waitFor(() => {
      expect(latestOnSubmit).to.have.been.calledOnceWith('');
    });
    expect(initialOnSubmit).to.not.have.been.called;
  });
});
