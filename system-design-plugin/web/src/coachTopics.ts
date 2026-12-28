type QuickPrompt = {
  label: string;
  prompt: string;
};

export function quickPrompts(hasAttempt: boolean, targetLevel: string): QuickPrompt[] {
  return [
    {
      label: 'Delivery plan',
      prompt:
        'Walk me through a concise 45-minute delivery plan for this problem: functional & non-functional requirements, core entities, key APIs, high-level architecture, and the top 2–3 deep dives.',
    },
    {
      label: 'Key patterns & techniques',
      prompt:
        'What are the 2–3 core system design patterns and technologies that unlock this problem? Explain when to reach for each and what problem it solves.',
    },
    {
      label: 'Work out the numbers',
      prompt:
        'Teach me the capacity estimates for this problem. Check any I already have, then work out the few that change the design, one step at a time with simple math. For each, tell me what it decides. Show me what breaks first if traffic grows 10x, and what to write on the whiteboard and say aloud.',
    },
    {
      label: 'Deep-dive tradeoffs',
      prompt:
        'Pick the most important design tradeoff here, starting with any choice my latest review says I have not defended. I may not know the alternatives, so explain what each one is and do the analysis for me. Compare two or three realistic options, including mine if I have one, in a table. Trace one request through each option, including a failure. If an interviewer would accept my choice, help me make it stronger and mention a better option separately. Which is better here, what does it cost, and what would change your choice?',
    },
    hasAttempt
      ? {
          label: 'Critique & level up',
          prompt: `Critique my design and help me level it up, using my latest interviewer review at the ${targetLevel} bar. Explain it like I'm five. Start with the main reason for my verdict and which scores are holding me back. Tell me if my design is overcomplicated and what to remove before anything I should add. Where an interviewer would accept my choice, keep it and help me make it stronger, and mention a better option separately. Then teach me the interviewer's top fixes one at a time, with diagrams of what goes wrong today and after the fix, what to draw on my whiteboard and what to say. Work out the estimates I need with me. Cover every other open point briefly and tell me what I have already fixed. Then answer the interviewer's follow-up question and finish with an ordered list of edits. If there is no review yet, critique the design independently.`,
        }
      : {
          label: `What ${targetLevel} looks like`,
          prompt: `What separates an average answer from a strong ${targetLevel} answer on this problem? Highlight the specific techniques and tradeoffs interviewers look for.`,
        },
  ];
}

export function comparePrompt(targetLevel: string): QuickPrompt {
  return {
    label: 'Compare two reference designs',
    prompt: `Give two contrasting ${targetLevel} reference designs for this problem that satisfy the same requirements. For each, trace the critical path, data model, scaling limit and failure recovery. Compare costs and tradeoffs, explain when to choose each, and contrast them with my attempt.`,
  };
}

/** Matches the check in `CritiqueCheck.java`, which sends critiques through a second request. */
export function isCritique(text: string): boolean {
  return text.trim().toLowerCase().startsWith('critique my design');
}

/** The shortcut that sent this text, even if the target level has changed since. */
export function shortcutName(text: string): string {
  const all = [...quickPrompts(true, ''), ...quickPrompts(false, ''), comparePrompt('')];
  const match = all.find(({ prompt }) => prompt.slice(0, 20) === text.slice(0, 20) && prompt.slice(-20) === text.slice(-20));
  return match?.label.trim() ?? '';
}
