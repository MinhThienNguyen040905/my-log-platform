package com.mylog.knowledge.application;

import com.mylog.analysis.application.KnowledgeRetriever;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.UUID;

/**
 * Approved knowledge excerpts for a topic, in the user's profile locale (spec 11-knowledge). Read-only:
 * no AI call. Reflective questions come from the companion (spec 10-companion), not from this module.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class RecommendationService {
    private final KnowledgeRetriever retriever;
    private final UserProfileUseCase profiles;
    public RecommendationService(KnowledgeRetriever retriever, UserProfileUseCase profiles) {
        this.retriever=retriever; this.profiles=profiles;
    }
    public List<KnowledgeRetriever.Passage> passages(UUID userId, String topicCode) {
        return retriever.retrieve(topicCode, profiles.get(userId).locale(), 3);
    }
}
