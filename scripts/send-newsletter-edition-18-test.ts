import {
  NewsletterEdition18TestSendError,
  executeNewsletterEdition18TestSend,
  newsletterEdition18TestEnvironmentFromProcess,
  parseNewsletterEdition18TestArguments,
} from "@/lib/newsletter/edition-18-test-send.server";

async function main(): Promise<void> {
  const request = parseNewsletterEdition18TestArguments(process.argv.slice(2));
  await executeNewsletterEdition18TestSend({
    request,
    environment: newsletterEdition18TestEnvironmentFromProcess(request.send),
    logger: (message) => console.log(message),
  });
}

void main().catch((error: unknown) => {
  if (error instanceof NewsletterEdition18TestSendError) {
    console.error(error.message);
  } else {
    console.error("Edition 18 protected test failed safely.");
  }
  process.exitCode = 1;
});
