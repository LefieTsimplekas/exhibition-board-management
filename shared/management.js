export const recordCategories = {
  decision: { label: 'Decisions', item: 'decision', owner: 'Approver', states: ['Awaiting decision','Under review','Decided'], fields: [['outcome','Decision or next action']] },
  risk: { label: 'Risks', item: 'risk', owner: 'Owner', states: ['Open','Mitigating','Resolved'], fields: [['impact','Impact'],['mitigation','Mitigation']] },
  exhibitor: { label: 'Exhibitors', item: 'exhibitor item', owner: 'Owner', states: ['Lead','Stand held','Confirmed'], fields: [['hall','Hall'],['stand','Stand'],['area','Area (m²)','number'],['payment','Payment status']] },
  finance: { label: 'Budget', item: 'budget item', owner: 'Owner', states: ['Awaiting approval','Approved','Closed'], fields: [['supplier','Supplier'],['budget','Budgeted (€)','number'],['committed','Committed (€)','number'],['invoiced','Invoiced (€)','number'],['paid','Paid (€)','number'],['forecast','Forecast (€)','number']] },
  marketing: { label: 'Marketing', item: 'marketing deliverable', owner: 'Owner', states: ['Planned','In production','Published'], fields: [['channel','Channel'],['asset','Asset or campaign']] },
  programme: { label: 'Programme & B2B', item: 'programme item', owner: 'Owner', states: ['Proposed','Coordinating','Confirmed'], fields: [['type','Type (session, hosted buyer or B2B meeting)'],['speaker','Speaker, buyer or partner'],['location','Location or meeting slot']] },
  onsite: { label: 'On-site', item: 'on-site item', owner: 'Owner', states: ['Open','In progress','Resolved'], fields: [['phase','Phase'],['location','Hall or location']] },
  document: { label: 'Documents', item: 'document', owner: 'Owner', states: ['Draft','In review','Current'], fields: [['type','Type (e.g. floorplan or SharePoint file)'],['revision','Revision']] },
  closeout: { label: 'Closeout', item: 'closeout item', owner: 'Owner', states: ['Pending','In progress','Complete'], fields: [['result','Result'],['lesson','Lesson for the next edition']] },
};

export const recordStates = ['open','in_progress','closed'];

export function httpsLink(input) {
  try {
    const url = new URL(input);
    return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
