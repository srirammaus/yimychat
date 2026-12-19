import { createNode } from "./nodeCatalog";

export const KEYWORDS_BY_TEMPLATE = {
  laundry_pickup: ["hi", "book pickup", "track laundry"],
  order_support: ["hi", "order status", "where is my order"],
  appointment_booking: ["hi", "book appointment"],
  general_questions: ["hi", "hello", "help"],
};

/** A small working starter flow for a newly created automation. */
export function buildStarterFlow({ connectionId, templateKey, templateName, actionKey }) {
  const trigger = createNode("trigger", { connectionId });
  trigger.config = { ...trigger.config, connectionId, keywords: KEYWORDS_BY_TEMPLATE[templateKey] || ["hi"] };

  const message = createNode("message");
  message.title = "Welcome message";
  message.config = {
    blocks: [
      {
        id: "b1",
        kind: "text",
        text: `Hi {{first_name}} 👋 Thanks for messaging. This is the start of your “${templateName}” flow — edit the wording and add the steps you need.`,
      },
    ],
  };

  const options = createNode("choices");
  options.title = "What can we help with?";
  options.config.question = "What would you like to do?";
  options.config.options = [
    { id: "opt_one", label: "First option", to: null },
    { id: "opt_two", label: "Second option", to: null },
  ];

  const action = createNode("action", { actionKey });
  action.title = "Look up details";

  const end = createNode("end");
  end.title = "Done";

  trigger.branches = [{ key: "match", label: "Keyword matched", to: message.id }];
  message.branches = [{ key: "next", label: "Then", to: options.id }];
  options.config.options[0].to = action.id;
  options.config.options[1].to = end.id;
  action.branches = action.branches.map((b) => ({ ...b, to: end.id }));
  options.branches = [{ key: "timeout", label: "No reply in 30 min", to: end.id }];

  return [trigger, message, options, action, end];
}