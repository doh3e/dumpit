package com.dumpit.push;

import com.google.firebase.ErrorCode;
import com.google.firebase.IncomingHttpResponse;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.MessagingErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class FcmPushSenderTest {

    FirebaseMessaging messaging = mock(FirebaseMessaging.class);
    FcmPushSender sender = new FcmPushSender(messaging);
    PushSender.PushMessage message = new PushSender.PushMessage("제목", "본문", "push-deadline", "home");

    @BeforeEach
    void setUp() {
        reset(messaging);
    }

    private FirebaseMessagingException failure(MessagingErrorCode code, IncomingHttpResponse response) {
        FirebaseMessagingException e = mock(FirebaseMessagingException.class);
        when(e.getMessagingErrorCode()).thenReturn(code);
        when(e.getHttpResponse()).thenReturn(response);
        when(e.getErrorCode()).thenReturn(ErrorCode.NOT_FOUND);
        return e;
    }

    @Test
    void 성공하면_OK() throws Exception {
        when(messaging.send(any(Message.class))).thenReturn("id");
        assertEquals(PushSender.SendResult.OK, sender.send("token-abcdef", message));
    }

    @Test
    void 미등록_토큰은_INVALID_TOKEN() throws Exception {
        FirebaseMessagingException ex = failure(MessagingErrorCode.UNREGISTERED, null);
        when(messaging.send(any(Message.class))).thenThrow(ex);
        assertEquals(PushSender.SendResult.INVALID_TOKEN, sender.send("token-abcdef", message));
    }

    @Test
    void 코드_없는_404는_토큰을_지우지_않고_ERROR() throws Exception {
        IncomingHttpResponse response = mock(IncomingHttpResponse.class);
        when(response.getStatusCode()).thenReturn(404);
        FirebaseMessagingException ex = failure(null, response);
        when(messaging.send(any(Message.class))).thenThrow(ex);
        assertEquals(PushSender.SendResult.ERROR, sender.send("token-abcdef", message));
    }

    @Test
    void 응답이_없는_실패도_짧은_토큰에서_예외없이_ERROR() throws Exception {
        FirebaseMessagingException ex = failure(null, null);
        when(messaging.send(any(Message.class))).thenThrow(ex);
        assertEquals(PushSender.SendResult.ERROR, sender.send("abc", message));
    }
}
