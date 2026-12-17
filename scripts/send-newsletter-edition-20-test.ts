import {
  NewsletterEdition20TestSendError,
  executeNewsletterEdition20TestSend,
  newsletterEdition20TestEnvironmentFromProcess,
  parseNewsletterEdition20TestArguments,
} from "@/lib/newsletter/edition-20-test-send.server";

async function main(): Promise<void> {
  const request = parseNewsletterEdition20TestArguments(process.argv.slice(2));
  await executeNewsletterEdition20TestSend({
    request,
    environment: newsletterEdition20TestEnvironmentFromProcess(request.send),
    logger: (message) => console.log(message),
  });
}

void main().catch((error: unknown) => {
  if (error instanceof NewsletterEdition20TestSendError) {
    console.error(error.message);
  } else {
    console.error("Edition 20 protected test failed safely.");
  }
  process.exitCode = 1;
});

