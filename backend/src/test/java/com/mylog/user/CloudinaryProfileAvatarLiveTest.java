package com.mylog.user;

import com.cloudinary.Cloudinary;
import com.mylog.platform.image.ImageInspectionService;
import com.mylog.platform.storage.CloudinaryProperties;
import com.mylog.user.application.AvatarImageProcessor;
import com.mylog.user.infrastructure.storage.CloudinaryProfileAvatarStorage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;

/** Explicit opt-in; uses a synthetic image only and deletes it even on assertion failure. */
@EnabledIfEnvironmentVariable(named = "MYLOG_AVATAR_LIVE_TEST", matches = "true")
class CloudinaryProfileAvatarLiveTest {
    @Test void authenticatedUploadCanBeDeliveredSignedAndDeleted() throws Exception {
        String cloud=System.getenv("MYLOG_CLOUDINARY_CLOUD_NAME");
        String key=System.getenv("MYLOG_CLOUDINARY_API_KEY");
        String secret=System.getenv("MYLOG_CLOUDINARY_API_SECRET");
        var client=new Cloudinary(Map.of("cloud_name",cloud,"api_key",key,"api_secret",secret));
        var beans=new StaticListableBeanFactory(); beans.addBean("cloudinary",client);
        var storage=new CloudinaryProfileAvatarStorage(beans.getBeanProvider(Cloudinary.class),
                new CloudinaryProperties(true,cloud,key,secret,"mylog-synthetic-check"));
        String id=storage.publicId(UUID.randomUUID());
        byte[] jpeg=new AvatarImageProcessor(new ImageInspectionService()).process(AvatarImageProcessorTest.syntheticPng(),"image/png");
        var http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();
        try {
            storage.upload(id,jpeg);
            var request=HttpRequest.newBuilder(URI.create(storage.signedUrl(id))).timeout(Duration.ofSeconds(30)).GET().build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofByteArray());
            assertThat(response.statusCode()).isEqualTo(200);
            assertThat(response.headers().firstValue("content-type").orElse("")).startsWith("image/jpeg");
            assertThat(response.body()).isEqualTo(jpeg);
            // No signature: authenticated original must not be publicly deliverable.
            String unsigned=client.url().secure(true).resourceType("image").type("authenticated").format("jpg").generate(id);
            var denied=http.send(HttpRequest.newBuilder(URI.create(unsigned)).timeout(Duration.ofSeconds(30)).GET().build(),
                    HttpResponse.BodyHandlers.discarding());
            assertThat(denied.statusCode()).isIn(401,403,404);
        } finally { storage.delete(id); }
        storage.delete(id); // Provider 'not found' is idempotent.
    }
}
