package com.mylog.analysis.infrastructure;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.Timeout;
import java.util.concurrent.TimeUnit;

/** Explicit cloud smoke on an isolated Testcontainers database; inherits only synthetic fixtures. */
@EnabledIfEnvironmentVariable(named="MYLOG_JOURNEY_LIVE_VERIFY",matches="true")
@Timeout(value=10,unit=TimeUnit.MINUTES)
class GeminiJourneyLiveIntegrationTest extends GeminiJourneyIntegrationTest {}
